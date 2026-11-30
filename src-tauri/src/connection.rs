//! A live terminal connection (SSH or Telnet) and its output pipeline.

use crate::ssh::SshLink;
use pulseterm_core::autoenable::AutoEnable;
use pulseterm_core::autologin::AutoLogin;
use pulseterm_core::model::{Credential, Session};
use pulseterm_core::redact::{strip_ansi, Redactor};
use pulseterm_core::transcript::TranscriptWriter;
use pulseterm_core::utf8::Utf8Stream;
use serde::Serialize;
use std::fs::File;
use std::io::BufWriter;
use std::sync::{Arc, Mutex};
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

pub struct OutputState {
    pub decoder: Utf8Stream,
    pub transcript: Option<TranscriptWriter<BufWriter<File>>>,
    pub autologin: Option<AutoLogin>,
    pub autoenable: Option<AutoEnable>,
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
        self.output.lock().unwrap().autoenable = None;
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
    pub fn on_output(&self, bytes: &[u8]) -> Option<String> {
        let (text, reply) = self.process(bytes);
        if !text.is_empty() {
            let mut out = self.output.lock().unwrap();
            out.history.push_str(&text);
            if out.history.len() > 100_000 {
                let drop_len = out.history.len() - 80_000;
                out.history.drain(..drop_len);
            }
            drop(out);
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

impl Drop for Connection {
    fn drop(&mut self) {
        if let Ok(mut o) = self.output.lock() {
            if let Some(t) = o.transcript.take() {
                let _ = t.finish();
            }
        }
    }
}
