//! Terminal sessions, prompts, transcripts and reachability probing.

use crate::connection::{ConnCmd, Connection, TermEvent};
use crate::error::{CmdError, CmdResult};
use crate::probe::{self, ProbeTarget};
use crate::state::{AppState, PromptAnswer};
use crate::{prompt, ssh, telnet_conn};
use pulseterm_core::model::Protocol;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
use tokio::sync::mpsc;

#[tauri::command]
pub async fn terminal_open(
    app: AppHandle,
    session_id: String,
    cols: u16,
    rows: u16,
    on_event: Channel<TermEvent>,
    override_username: Option<String>,
) -> CmdResult<String> {
    let st = app.state::<AppState>();
    let ws = st.with_store(|s| s.workspace())?;
    let mut session = ws
        .sessions
        .iter()
        .find(|s| s.id == session_id)
        .cloned()
        .ok_or_else(|| CmdError::new("not_found", "session not found"))?;
    if let Some(ref u) = override_username {
        let trimmed = u.trim();
        if !trimmed.is_empty() {
            session.username = trimmed.to_string();
        }
    }
    let id = pulseterm_core::new_id();
    let (tx, rx) = mpsc::unbounded_channel();
    let conn = Arc::new(Connection::new(id.clone(), session_id, tx, on_event));
    st.conns.lock().unwrap().insert(id.clone(), conn.clone());

    let app2 = app.clone();
    let conn_id = id.clone();
    tauri::async_runtime::spawn(async move {
        let cols = if cols < 40 { 120 } else { cols.max(20) };
        let rows = if rows < 10 { 35 } else { rows.max(5) };
        match session.protocol {
            Protocol::Ssh => ssh::run(app2.clone(), conn, session, ws, cols, rows, rx).await,
            Protocol::Telnet => telnet_conn::run(app2.clone(), conn, session, cols, rows, rx).await,
            Protocol::Serial => crate::serial_conn::run(app2.clone(), conn, session, rx).await,
        }
        app2.state::<AppState>().conns.lock().unwrap().remove(&conn_id);
    });
    Ok(id)
}

#[tauri::command]
pub fn terminal_write(state: State<'_, AppState>, conn_id: String, data: String) -> CmdResult<()> {
    let c = state.connection(&conn_id)?;
    c.tx.send(ConnCmd::Data(data.into_bytes())).map_err(|_| CmdError::new("closed", "connection closed"))
}

/// Write the same input to many connections at once (MultiExec).
#[tauri::command]
pub fn terminal_broadcast(state: State<'_, AppState>, conn_ids: Vec<String>, data: String) {
    let conns = state.conns.lock().unwrap();
    for id in conn_ids {
        if let Some(c) = conns.get(&id) {
            let _ = c.tx.send(ConnCmd::Data(data.clone().into_bytes()));
        }
    }
}

#[tauri::command]
pub fn terminal_resize(state: State<'_, AppState>, conn_id: String, cols: u16, rows: u16) -> CmdResult<()> {
    let c = state.connection(&conn_id)?;
    let _ = c.tx.send(ConnCmd::Resize(cols.max(20), rows.max(5)));
    Ok(())
}

#[tauri::command]
pub fn terminal_close(state: State<'_, AppState>, conn_id: String) {
    if let Ok(c) = state.connection(&conn_id) {
        let _ = c.tx.send(ConnCmd::Close);
    }
}

#[tauri::command]
pub fn prompt_respond(app: AppHandle, id: String, answer: PromptAnswer) -> bool {
    prompt::respond(&app, &id, answer)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscriptInfo {
    pub path: String,
}

fn sanitize(name: &str) -> String {
    name.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '.' { c } else { '_' }).collect()
}

#[tauri::command]
pub fn transcript_start(app: AppHandle, conn_id: String, path: Option<String>) -> CmdResult<TranscriptInfo> {
    let st = app.state::<AppState>();
    let conn = st.connection(&conn_id)?;
    let session = st
        .with_store(|s| Ok(s.workspace()?.sessions.into_iter().find(|x| x.id == conn.session_id)))?
        .ok_or_else(|| CmdError::new("not_found", "session not found"))?;
    let path = match path {
        Some(p) => PathBuf::from(p),
        None => {
            let dir = st.settings().transcript_dir.map(PathBuf::from).unwrap_or_else(|| st.paths.data_dir.join("logs"));
            std::fs::create_dir_all(&dir)?;
            dir.join(format!("{}-{}.log", sanitize(&session.name), pulseterm_core::now_unix()))
        }
    };
    let header = format!(
        "# PulseTerm transcript — {} ({}:{}) — started at unix {} — secrets redacted",
        session.name,
        session.host,
        session.port,
        pulseterm_core::now_unix()
    );
    conn.start_transcript(&path, &header)?;
    Ok(TranscriptInfo { path: path.to_string_lossy().into_owned() })
}

#[tauri::command]
pub fn transcript_stop(state: State<'_, AppState>, conn_id: String) -> CmdResult<bool> {
    Ok(state.connection(&conn_id)?.stop_transcript()?)
}

#[tauri::command]
pub async fn probe_hosts(targets: Vec<ProbeTarget>) -> HashMap<String, bool> {
    probe::probe_all(targets, 1500).await
}

#[tauri::command]
pub fn terminal_attach(
    state: State<'_, AppState>,
    conn_id: String,
    cols: u16,
    rows: u16,
    on_event: Channel<TermEvent>,
) -> CmdResult<String> {
    let c = state.connection(&conn_id)?;
    *c.events.lock().unwrap() = on_event.clone();

    // 1. Send status connected
    let _ = on_event.send(TermEvent::Status {
        state: "connected".into(),
        message: "attached".into(),
    });

    // 2. Replay history to restore terminal screen
    let hist = c.output.lock().unwrap().history.clone();
    if !hist.is_empty() {
        let _ = on_event.send(TermEvent::Data { data: hist });
    }

    // 3. Resize pty
    let c_cols = if cols < 40 { 120 } else { cols.max(20) };
    let c_rows = if rows < 10 { 35 } else { rows.max(5) };
    let _ = c.tx.send(ConnCmd::Resize(c_cols, c_rows));

    Ok(c.id.clone())
}

#[tauri::command]
pub async fn detach_window(
    app: AppHandle,
    session_id: String,
    title: String,
    conn_id: Option<String>,
    x: Option<i32>,
    y: Option<i32>,
    width: Option<f64>,
    height: Option<f64>,
) -> CmdResult<()> {
    let clean_id = session_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .collect::<String>();
    let label = format!("popout-{}", clean_id);

    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }

    let escaped_session_id = session_id.replace('\\', "\\\\").replace('"', "\\\"");
    let escaped_title = title.replace('\\', "\\\\").replace('"', "\\\"");
    let escaped_conn_id = conn_id.as_deref().unwrap_or("").replace('\\', "\\\\").replace('"', "\\\"");
    let init_script = format!(
        r#"
        window.__IS_POPOUT__ = true;
        window.__POPOUT_SESSION_ID__ = "{escaped_session_id}";
        window.__POPOUT_TITLE__ = "{escaped_title}";
        window.__POPOUT_CONN_ID__ = "{escaped_conn_id}";
        "#
    );

    let mut builder = tauri::WebviewWindowBuilder::new(&app, &label, tauri::WebviewUrl::default())
        .title(&format!("NexTerm — {title}"))
        .inner_size(width.unwrap_or(960.0), height.unwrap_or(640.0))
        .min_inner_size(480.0, 320.0)
        .decorations(false)
        .initialization_script(&init_script);

    if let (Some(px), Some(py)) = (x, y) {
        if px >= -2000 && py >= -1000 {
            builder = builder.position(px as f64, py as f64);
        }
    }

    let win = builder
        .build()
        .map_err(|e| CmdError::new("window", format!("Failed to create detached window: {e}")))?;

    if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../../icons/icon.png")) {
        let _ = win.set_icon(icon);
    }

    Ok(())
}

#[tauri::command]
pub fn window_minimize(app: AppHandle, label: Option<String>) -> CmdResult<()> {
    let target = label.unwrap_or_else(|| "main".to_string());
    if let Some(w) = app.get_webview_window(&target) {
        let _ = w.minimize();
    }
    Ok(())
}

#[tauri::command]
pub fn window_toggle_maximize(app: AppHandle, label: Option<String>) -> CmdResult<bool> {
    let target = label.unwrap_or_else(|| "main".to_string());
    if let Some(w) = app.get_webview_window(&target) {
        if let Ok(maximized) = w.is_maximized() {
            if maximized {
                let _ = w.unmaximize();
                return Ok(false);
            } else {
                let _ = w.maximize();
                return Ok(true);
            }
        }
    }
    Ok(false)
}

#[tauri::command]
pub fn window_is_maximized(app: AppHandle, label: Option<String>) -> CmdResult<bool> {
    let target = label.unwrap_or_else(|| "main".to_string());
    if let Some(w) = app.get_webview_window(&target) {
        return Ok(w.is_maximized().unwrap_or(false));
    }
    Ok(false)
}

#[tauri::command]
pub fn close_window(app: AppHandle, label: Option<String>) -> CmdResult<()> {
    let target = label.unwrap_or_else(|| "main".to_string());
    if let Some(w) = app.get_webview_window(&target) {
        let _ = w.close();
    }
    Ok(())
}

#[tauri::command]
pub async fn check_tabbar_dock(app: AppHandle, label: String) -> CmdResult<bool> {
    if let (Some(main_win), Some(popout_win)) = (app.get_webview_window("main"), app.get_webview_window(&label)) {
        if let (Ok(main_pos), Ok(main_size), Ok(pop_pos)) = (main_win.outer_position(), main_win.outer_size(), popout_win.outer_position()) {
            let in_x = pop_pos.x >= main_pos.x - 80 && pop_pos.x <= main_pos.x + main_size.width as i32 + 80;
            let in_y = pop_pos.y >= main_pos.y - 40 && pop_pos.y <= main_pos.y + 180;
            if in_x && in_y {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PingOutput {
    pub success: bool,
    pub output: String,
}

#[tauri::command]
pub async fn ping_host(host: String) -> CmdResult<PingOutput> {
    let clean = host.trim().to_string();
    if clean.is_empty() {
        return Err(CmdError::new("invalid_host", "Host cannot be empty"));
    }

    let res = tokio::task::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let mut cmd = std::process::Command::new("ping");
            cmd.args(&["-n", "4", &clean]);
            cmd.output()
        }
        #[cfg(not(target_os = "windows"))]
        {
            let mut cmd = std::process::Command::new("ping");
            cmd.args(&["-c", "4", "-W", "2", &clean]);
            cmd.output()
        }
    })
    .await
    .map_err(|e| CmdError::new("ping_failed", format!("Task failed: {}", e)))?;

    match res {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout).to_string();
            let stderr = String::from_utf8_lossy(&out.stderr).to_string();
            let full = if stderr.is_empty() {
                stdout
            } else if stdout.is_empty() {
                stderr
            } else {
                format!("{}\n{}", stdout, stderr)
            };
            Ok(PingOutput {
                success: out.status.success(),
                output: full,
            })
        }
        Err(e) => Err(CmdError::new("ping_failed", format!("Failed to run ping: {}", e))),
    }
}
