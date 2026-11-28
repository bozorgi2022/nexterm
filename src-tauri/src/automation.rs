//! Headless automation: bulk command runs and configuration backups.

use crate::connection::Connection;
use crate::error::{CmdError, CmdResult};
use crate::state::AppState;
use crate::{ssh, telnet_conn};
use pulseterm_core::capture::{Action, Capture, CaptureConfig, CommandOutput};
use pulseterm_core::configs::ConfigMeta;
use pulseterm_core::model::{DeviceType, Protocol, Session, Workspace};
use pulseterm_core::telnet::encode_input;
use russh::{ChannelMsg, Disconnect};
use serde::Serialize;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::Semaphore;

pub const CONCURRENCY: usize = 8;

pub struct Captured {
    pub results: Vec<CommandOutput>,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkEvent {
    pub session_id: String,
    /// running | ok | error | changed | unchanged
    pub status: &'static str,
    pub results: Vec<CommandOutput>,
    pub warnings: Vec<String>,
    pub error: Option<String>,
    pub duration_ms: u64,
    pub meta: Option<ConfigMeta>,
}

impl BulkEvent {
    pub fn running(id: &str) -> Self {
        BulkEvent { session_id: id.into(), status: "running", results: vec![], warnings: vec![], error: None, duration_ms: 0, meta: None }
    }
}

fn config_for(app: &AppHandle, s: &Session, ws: &Workspace, commands: Vec<String>, timeout_ms: u64) -> CaptureConfig {
    let enable_secret = if s.auto_enable && s.os_profile.supports_enable() {
        ssh::credential_for(app, s, ws)
            .ok()
            .flatten()
            .and_then(|c| c.enable_password.clone().map(|p| p.expose().to_owned()))
            .filter(|p| !p.is_empty())
    } else {
        None
    };
    CaptureConfig {
        commands,
        pager_off: s.os_profile.pager_off_command().map(Into::into),
        enable_secret,
        command_timeout_ms: timeout_ms,
    }
}

/// Log in, run `commands` in an interactive shell and collect each one's output.
pub async fn capture(app: &AppHandle, s: &Session, ws: &Workspace, commands: Vec<String>, interactive: bool, timeout_ms: u64) -> CmdResult<Captured> {
    let total = Duration::from_millis(timeout_ms * (commands.len() as u64 + 2) + 45_000);
    let cfg = config_for(app, s, ws, commands, timeout_ms);
    let conn = Connection::headless(s.id.clone(), interactive);
    let fut = async {
        match s.protocol {
            Protocol::Ssh => capture_ssh(app, &conn, s, ws, cfg).await,
            Protocol::Telnet => capture_telnet(app, &conn, s, cfg).await,
            Protocol::Serial => Err(CmdError::new("unsupported", "bulk runs and backups are not available for serial consoles")),
        }
    };
    tokio::time::timeout(total, fut).await.map_err(|_| CmdError::new("timeout", "device did not finish in time"))?
}

fn finish(actions: Vec<Action>) -> Result<(Vec<String>, Option<Captured>), CmdError> {
    let mut sends = vec![];
    for a in actions {
        match a {
            Action::Send(s) => sends.push(s),
            Action::Done { results, warnings } => return Ok((sends, Some(Captured { results, warnings }))),
            Action::Fail(m) => return Err(CmdError::new("capture", m)),
        }
    }
    Ok((sends, None))
}

async fn capture_ssh(app: &AppHandle, conn: &Connection, s: &Session, ws: &Workspace, cfg: CaptureConfig) -> CmdResult<Captured> {
    let link = ssh::connect(app, conn, s, ws).await?;
    conn.disarm_autoenable();
    let mut ch = link.handle.channel_open_session().await?;
    ch.request_pty(false, "vt100", 250, 100, 0, 0, &[]).await?;
    ch.request_shell(false).await?;
    let start = Instant::now();
    let ms = || start.elapsed().as_millis() as u64;
    let mut cap = Capture::new(cfg, 0);
    let mut tick = tokio::time::interval(Duration::from_millis(100));
    let result = loop {
        let actions = tokio::select! {
            msg = ch.wait() => match msg {
                Some(ChannelMsg::Data { ref data }) | Some(ChannelMsg::ExtendedData { ref data, .. }) => {
                    let (text, reply) = conn.process(data);
                    if let Some(r) = reply {
                        ch.data(r.as_bytes()).await?;
                    }
                    cap.feed(&text, ms())
                }
                Some(ChannelMsg::Close) | None => break Err(CmdError::new("closed", "device closed the session before the commands finished")),
                Some(_) => vec![],
            },
            _ = tick.tick() => cap.tick(ms()),
        };
        let (sends, done) = finish(actions)?;
        for x in sends {
            ch.data(x.as_bytes()).await?;
        }
        if let Some(c) = done {
            let _ = ch.data(&b"exit\r"[..]).await;
            break Ok(c);
        }
    };
    let _ = link.handle.disconnect(Disconnect::ByApplication, "bye", "en").await;
    result
}

async fn capture_telnet(app: &AppHandle, conn: &Connection, s: &Session, cfg: CaptureConfig) -> CmdResult<Captured> {
    let telnet_conn::TelnetLink { mut rd, mut wr, mut parser } =
        telnet_conn::open(app, conn, s, 250, 100).await.map_err(|e| CmdError::new("telnet", e))?;
    conn.disarm_autoenable();
    let start = Instant::now();
    let ms = || start.elapsed().as_millis() as u64;
    let mut cap = Capture::new(cfg, 0);
    let mut tick = tokio::time::interval(Duration::from_millis(100));
    let mut buf = vec![0u8; 16 * 1024];
    loop {
        let actions = tokio::select! {
            n = rd.read(&mut buf) => {
                let n = n?;
                if n == 0 {
                    return Err(CmdError::new("closed", "device closed the connection before the commands finished"));
                }
                let p = parser.feed(&buf[..n]);
                if !p.reply.is_empty() {
                    wr.write_all(&p.reply).await?;
                }
                let (text, reply) = conn.process(&p.data);
                if let Some(r) = reply {
                    wr.write_all(&encode_input(r.as_bytes())).await?;
                }
                cap.feed(&text, ms())
            }
            _ = tick.tick() => cap.tick(ms()),
        };
        let (sends, done) = finish(actions)?;
        for x in sends {
            wr.write_all(&encode_input(x.as_bytes())).await?;
        }
        if let Some(c) = done {
            let _ = wr.write_all(b"exit\r\n").await;
            let _ = wr.shutdown().await;
            return Ok(c);
        }
    }
}

fn sessions_by_id(ws: &Workspace, ids: &[String]) -> Vec<Session> {
    ids.iter().filter_map(|id| ws.sessions.iter().find(|s| &s.id == id).cloned()).collect()
}

/// Run `commands` on many devices (bounded concurrency), streaming per-device results.
pub async fn bulk_run(app: AppHandle, ids: Vec<String>, commands: Vec<String>, timeout_ms: u64, events: Channel<BulkEvent>) -> CmdResult<()> {
    let ws = app.state::<AppState>().with_store(|s| s.workspace())?;
    let sem = Arc::new(Semaphore::new(CONCURRENCY));
    for s in sessions_by_id(&ws, &ids) {
        let (app, ws, sem, events, commands) = (app.clone(), ws.clone(), sem.clone(), events.clone(), commands.clone());
        tauri::async_runtime::spawn(async move {
            let _permit = sem.acquire_owned().await;
            let _ = events.send(BulkEvent::running(&s.id));
            let t = Instant::now();
            let mut ev = BulkEvent::running(&s.id);
            match capture(&app, &s, &ws, commands, true, timeout_ms).await {
                Ok(c) => {
                    ev.status = "ok";
                    ev.results = c.results;
                    ev.warnings = c.warnings;
                }
                Err(e) => {
                    ev.status = "error";
                    ev.error = Some(e.message);
                }
            }
            ev.duration_ms = t.elapsed().as_millis() as u64;
            let _ = events.send(ev);
        });
    }
    Ok(())
}

/// Sessions eligible for configuration backup.
pub fn backup_targets(ws: &Workspace) -> Vec<String> {
    ws.sessions
        .iter()
        .filter(|s| s.protocol != Protocol::Serial && s.os_profile.config_command().is_some() && s.device_type != DeviceType::LinuxServer)
        .map(|s| s.id.clone())
        .collect()
}

#[derive(Clone, Copy, Debug, Default, Serialize)]
pub struct BackupSummary {
    pub changed: usize,
    pub unchanged: usize,
    pub failed: usize,
}

/// Back up the running configuration of each device into the vault.
pub async fn run_backups(app: AppHandle, ids: Vec<String>, interactive: bool, events: Option<Channel<BulkEvent>>) -> BackupSummary {
    let ws = match app.state::<AppState>().with_store(|s| s.workspace()) {
        Ok(w) => w,
        Err(_) => return BackupSummary::default(),
    };
    let keep = app.state::<AppState>().settings().backup_keep.max(1) as usize;
    let sem = Arc::new(Semaphore::new(CONCURRENCY));
    let summary = Arc::new(std::sync::Mutex::new(BackupSummary::default()));
    let mut handles = vec![];
    for s in sessions_by_id(&ws, &ids) {
        let (app, ws, sem, events, summary) = (app.clone(), ws.clone(), sem.clone(), events.clone(), summary.clone());
        handles.push(tauri::async_runtime::spawn(async move {
            let _permit = sem.acquire_owned().await;
            if let Some(e) = &events {
                let _ = e.send(BulkEvent::running(&s.id));
            }
            let t = Instant::now();
            let mut ev = BulkEvent::running(&s.id);
            let outcome = async {
                let cmd = s.os_profile.config_command().ok_or_else(|| CmdError::new("unsupported", "no config command for this OS profile"))?;
                let c = capture(&app, &s, &ws, vec![cmd.to_string()], interactive, 120_000).await?;
                let text = c.results.first().map(|r| r.output.clone()).unwrap_or_default();
                let text_lower = text.to_ascii_lowercase();
                if text.lines().count() < 3
                    || text_lower.contains("% invalid")
                    || text_lower.contains("% authorization failed")
                    || text_lower.contains("% permission denied")
                    || text_lower.contains("bad command")
                    || text_lower.contains("syntax error")
                {
                    return Err(CmdError::new("capture", "configuration output is invalid or command was rejected — check privilege level / enable secret"));
                }
                let (stored, meta) = app
                    .state::<AppState>()
                    .with_store(|st| st.save_config(&s.id, cmd, &text, pulseterm_core::now_unix(), keep))?;
                Ok::<_, CmdError>((stored, meta, c.warnings))
            }
            .await;
            let mut sum = summary.lock().unwrap();
            match outcome {
                Ok((stored, meta, warnings)) => {
                    ev.status = if stored { "changed" } else { "unchanged" };
                    ev.meta = Some(meta);
                    ev.warnings = warnings;
                    if stored {
                        sum.changed += 1;
                    } else {
                        sum.unchanged += 1;
                    }
                }
                Err(e) => {
                    ev.status = "error";
                    ev.error = Some(e.message);
                    sum.failed += 1;
                }
            }
            drop(sum);
            ev.duration_ms = t.elapsed().as_millis() as u64;
            if let Some(e) = &events {
                let _ = e.send(ev);
            }
        }));
    }
    for h in handles {
        let _ = h.await;
    }
    let s = *summary.lock().unwrap();
    s
}
