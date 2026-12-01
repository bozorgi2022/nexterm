//! A live terminal connection (SSH or Telnet) and its output pipeline.

use crate::ssh::SshLink;
use pulseterm_core::autoenable::AutoEnable;
use pulseterm_core::autologin::AutoLogin;
use pulseterm_core::model::{Credential, DeviceType, OsProfile, Session};
use pulseterm_core::prompt;
use pulseterm_core::redact::{strip_ansi, Redactor};
use pulseterm_core::transcript::TranscriptWriter;
use pulseterm_core::utf8::Utf8Stream;
use serde::Serialize;
use std::fs::File;
use std::io::BufWriter;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use tokio::sync::mpsc;

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum TermEvent {
    /// connecting | authenticating | connected | error
    Status { state: String, message: String },
    Data { data: String },
    /// Background telemetry / OS-version probe output (never printed to xterm).
    Telemetry { data: String },
    /// `clean` = the remote side ended the session normally (exit/logout/quit/Ctrl+D).
    #[serde(rename_all = "camelCase")]
    Closed { reason: String, clean: bool, exit_status: Option<u32> },
}

pub enum ConnCmd {
    Data(Vec<u8>),
    Resize(u16, u16),
    Close,
}

pub struct Connection {
    pub id: String,
    pub session_id: String,
    pub tx: mpsc::UnboundedSender<ConnCmd>,
    pub events: Mutex<Channel<TermEvent>>,
    pub ssh: tokio::sync::Mutex<Option<Arc<SshLink>>>,
    pub sftp: tokio::sync::Mutex<Option<Arc<russh_sftp::client::SftpSession>>>,
    /// `false` for unattended work (scheduled backups): never prompt the user —
    /// unknown host keys and missing passwords fail instead.
    pub interactive: bool,
    pub output: Mutex<OutputState>,
}

pub enum ProbeStage {
    Armed,
    Collecting { started_at: Instant, buf: String },
    Done,
}

pub struct InbandProbe {
    pub command: String,
    pub stage: ProbeStage,
}

pub struct OutputState {
    pub decoder: Utf8Stream,
    pub transcript: Option<TranscriptWriter<BufWriter<File>>>,
    pub autologin: Option<AutoLogin>,
    pub autoenable: Option<AutoEnable>,
    pub probe: Option<InbandProbe>,
    pub plain_tail: String,
    pub secrets: Vec<String>,
    pub history: String,
}

impl Connection {
    pub fn new(id: String, session_id: String, tx: mpsc::UnboundedSender<ConnCmd>, events: Channel<TermEvent>) -> Self {
        Connection {
            id,
            session_id,
            tx,
            events: Mutex::new(events),
            ssh: tokio::sync::Mutex::new(None),
            sftp: tokio::sync::Mutex::new(None),
            interactive: true,
            output: Mutex::new(OutputState {
                decoder: Utf8Stream::default(),
                transcript: None,
                autologin: None,
                autoenable: None,
                probe: None,
                plain_tail: String::new(),
                secrets: vec![],
                history: String::new(),
            }),
        }
    }

    /// A connection with no terminal attached (bulk run / config backup).
    pub fn headless(session_id: String, interactive: bool) -> Self {
        let (tx, _rx) = mpsc::unbounded_channel();
        let events: Channel<TermEvent> = Channel::new(|_| Ok(()));
        let mut c = Connection::new(pulseterm_core::new_id(), session_id, tx, events);
        c.interactive = interactive;
        c
    }

    pub fn set_autoenable(&self, a: AutoEnable) {
        self.output.lock().unwrap().autoenable = Some(a);
    }

    /// Headless capture performs `enable` itself (and reports failures).
    pub fn disarm_autoenable(&self) {
        let mut out = self.output.lock().unwrap();
        out.autoenable = None;
        out.probe = None;
    }

    pub fn set_inband_probe(&self, command: impl Into<String>) {
        self.output.lock().unwrap().probe = Some(InbandProbe {
            command: command.into(),
            stage: ProbeStage::Armed,
        });
    }

    /// Cancel any pending/active silent probe as soon as the user types a key,
    /// flushing any partial telemetry already received.
    pub fn cancel_inband_probe(&self) {
        let flushed = {
            let mut out = self.output.lock().unwrap();
            match out.probe.as_mut() {
                Some(p) => match &mut p.stage {
                    ProbeStage::Armed => {
                        p.stage = ProbeStage::Done;
                        None
                    }
                    ProbeStage::Collecting { buf, .. } => {
                        let data = std::mem::take(buf);
                        p.stage = ProbeStage::Done;
                        if data.is_empty() { None } else { Some(data) }
                    }
                    ProbeStage::Done => None,
                },
                None => None,
            }
        };
        if let Some(data) = flushed {
            self.telemetry(data);
        }
    }

    pub fn status(&self, state: &str, message: impl Into<String>) {
        let _ = self.events.lock().unwrap().send(TermEvent::Status { state: state.into(), message: message.into() });
    }

    pub fn telemetry(&self, data: impl Into<String>) {
        let _ = self.events.lock().unwrap().send(TermEvent::Telemetry { data: data.into() });
    }

    pub fn closed(&self, reason: impl Into<String>, clean: bool, exit_status: Option<u32>) {
        let _ = self.events.lock().unwrap().send(TermEvent::Closed { reason: reason.into(), clean, exit_status });
    }

    pub fn set_secrets(&self, secrets: Vec<String>) {
        self.output.lock().unwrap().secrets = secrets;
    }

    pub fn set_autologin(&self, a: AutoLogin) {
        self.output.lock().unwrap().autologin = Some(a);
    }

    pub fn start_transcript(&self, path: &std::path::Path, header: &str) -> std::io::Result<()> {
        let mut out = self.output.lock().unwrap();
        let file = BufWriter::new(File::create(path)?);
        out.transcript = Some(TranscriptWriter::new(file, Redactor::new(out.secrets.clone()), header)?);
        Ok(())
    }

    pub fn stop_transcript(&self) -> std::io::Result<bool> {
        let t = self.output.lock().unwrap().transcript.take();
        match t {
            Some(t) => {
                t.finish()?;
                Ok(true)
            }
            None => Ok(false),
        }
    }

    /// Decode → transcript → auto-login → auto-enable. Returns the decoded text and
    /// any reply the automation wants sent to the device.
    pub fn process(&self, bytes: &[u8]) -> (String, Option<String>) {
        let mut out = self.output.lock().unwrap();
        let text = out.decoder.decode(bytes);
        if text.is_empty() {
            return (text, None);
        }
        if let Some(t) = out.transcript.as_mut() {
            if let Err(e) = t.feed(&text) {
                log::warn!("transcript write failed: {e}");
                out.transcript = None;
            }
        }
        let plain = strip_ansi(&text);
        let mut reply = match out.autologin.as_mut() {
            Some(a) if a.is_active() => a.feed(&plain),
            _ => None,
        };
        let login_busy = out.autologin.as_ref().is_some_and(|a| a.is_active());
        if reply.is_none() && !login_busy {
            if let Some(e) = out.autoenable.as_mut().filter(|e| e.is_active()) {
                reply = e.feed(&plain);
            }
        }
        (text, reply)
    }

    /// Like [`process`] and forwards the text to the terminal UI.
    /// When an in-band switch version probe is active, suppresses the probe's
    /// echo/output from xterm and routes it directly to [`TermEvent::Telemetry`].
    pub fn on_output(&self, bytes: &[u8]) -> Option<String> {
        let (text, mut reply) = self.process(bytes);
        if text.is_empty() {
            return reply;
        }
        let plain = strip_ansi(&text);
        let mut suppressed = false;
        let mut telemetry_payload: Option<String> = None;

        {
            let mut out = self.output.lock().unwrap();
            out.plain_tail.push_str(&plain);
            if out.plain_tail.len() > 256 {
                let mut idx = out.plain_tail.len() - 256;
                while !out.plain_tail.is_char_boundary(idx) {
                    idx += 1;
                }
                out.plain_tail.drain(..idx);
            }

            let login_busy = out.autologin.as_ref().is_some_and(|a| a.is_active());
            let enable_busy = out.autoenable.as_ref().is_some_and(|e| e.is_active());
            let tail_prompt = prompt::is_prompt(prompt::last_line(&out.plain_tail));

            if let Some(p) = out.probe.as_mut() {
                match &mut p.stage {
                    ProbeStage::Collecting { started_at, buf } => {
                        suppressed = true;
                        buf.push_str(&plain);
                        if prompt::is_pager(buf) {
                            telemetry_payload = Some(std::mem::take(buf));
                            p.stage = ProbeStage::Done;
                            reply = Some("q".to_string());
                        } else if (buf.contains('\n') && prompt::is_prompt(prompt::last_line(buf)))
                            || started_at.elapsed() > Duration::from_secs(3)
                            || buf.len() > 8192
                        {
                            telemetry_payload = Some(std::mem::take(buf));
                            p.stage = ProbeStage::Done;
                        }
                    }
                    ProbeStage::Armed => {
                        if reply.is_none() && !login_busy && !enable_busy && tail_prompt {
                            let cmd = p.command.clone();
                            p.stage = ProbeStage::Collecting {
                                started_at: Instant::now(),
                                buf: String::new(),
                            };
                            reply = Some(cmd);
                        }
                    }
                    ProbeStage::Done => {}
                }
            }

            if !suppressed {
                out.history.push_str(&text);
                if out.history.len() > 100_000 {
                    let mut drop_len = out.history.len() - 80_000;
                    while !out.history.is_char_boundary(drop_len) {
                        drop_len += 1;
                    }
                    out.history.drain(..drop_len);
                }
            }
        }

        if let Some(data) = telemetry_payload {
            if !data.is_empty() {
                self.telemetry(data);
            }
        }
        if !suppressed {
            let _ = self.events.lock().unwrap().send(TermEvent::Data { data: text });
        }
        reply
    }
}

/// Arm auto-enable when the session asks for it and the credential has an enable secret.
pub fn arm_autoenable(conn: &Connection, s: &Session, cred: Option<&Credential>) {
    if !s.auto_enable || !s.os_profile.supports_enable() {
        return;
    }
    if let Some(secret) = cred.and_then(|c| c.enable_password.as_ref()).filter(|p| !p.is_empty()) {
        conn.set_autoenable(AutoEnable::new(secret.expose()));
    }
}

/// Arm an invisible in-band version probe for network switches (Cisco IOS/NX-OS, KT-NOS)
/// that do not support secondary SSH exec channels or connect over Telnet.
pub fn arm_inband_probe(conn: &Connection, s: &Session) {
    if !conn.interactive {
        return;
    }
    let cmd = match s.os_profile {
        OsProfile::CiscoNxos => Some("show version | egrep -i 'version|uptime'\r"),
        OsProfile::CiscoIos => Some("show version | include Version|uptime\r"),
        OsProfile::KtNos => Some("show version\r"),
        OsProfile::Generic => match s.device_type {
            DeviceType::Core | DeviceType::Distribution | DeviceType::Access => {
                Some("show version | include Version|uptime\r")
            }
            DeviceType::Industrial => Some("show version\r"),
            _ => None,
        },
        _ => None,
    };
    if let Some(c) = cmd {
        conn.set_inband_probe(c);
    }
}

impl Drop for Connection {
    fn drop(&mut self) {
        if let Ok(mut o) = self.output.lock() {
            if let Some(t) = o.transcript.take() {
                let _ = t.finish();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inband_cisco_probe_suppresses_output_and_emits_telemetry() {
        let seen_data = Arc::new(Mutex::new(Vec::<String>::new()));
        let seen_telemetry = Arc::new(Mutex::new(Vec::<String>::new()));
        let d_clone = seen_data.clone();
        let t_clone = seen_telemetry.clone();

        let (tx, _rx) = mpsc::unbounded_channel();
        let ch: Channel<TermEvent> = Channel::new(move |body| {
            if let tauri::ipc::InvokeResponseBody::Json(s) = body {
                if s.contains("\"type\":\"data\"") {
                    d_clone.lock().unwrap().push(s);
                } else if s.contains("\"type\":\"telemetry\"") {
                    t_clone.lock().unwrap().push(s);
                }
            }
            Ok(())
        });

        let conn = Connection::new("c1".into(), "s1".into(), tx, ch);
        conn.set_inband_probe("show version | include Version|uptime\r");

        // 1. Initial login banner + Cisco prompt -> shown to user AND triggers silent probe command
        let reply = conn.on_output(b"\r\nWelcome\r\nBozorgi-Ejlas#");
        assert_eq!(reply.as_deref(), Some("show version | include Version|uptime\r"));
        assert_eq!(seen_data.lock().unwrap().len(), 1);
        assert!(seen_telemetry.lock().unwrap().is_empty());

        // 2. Switch echoes command + version + trailing prompt -> suppressed from terminal, sent to telemetry
        let reply2 = conn.on_output(
            b"show version | include Version|uptime\r\nCisco IOS Software, C2960X Software, Version 15.2(7)E7\r\nBozorgi-Ejlas uptime is 5 weeks, 1 day\r\nBozorgi-Ejlas#",
        );
        assert!(reply2.is_none());
        assert_eq!(seen_data.lock().unwrap().len(), 1); // still only initial prompt!
        assert_eq!(seen_telemetry.lock().unwrap().len(), 1);
        assert!(seen_telemetry.lock().unwrap()[0].contains("15.2(7)E7"));

        // 3. Subsequent normal output flows normally to terminal
        let reply3 = conn.on_output(b"show ip int brief\r\nVlan1 172.10.246.254 up\r\nBozorgi-Ejlas#");
        assert!(reply3.is_none());
        assert_eq!(seen_data.lock().unwrap().len(), 2);
    }
}
