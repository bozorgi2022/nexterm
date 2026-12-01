//! Telnet transport: TCP + the core protocol state machine + in-shell auto-login/enable.

use crate::connection::{arm_autoenable, arm_inband_probe, ConnCmd, Connection};
use crate::state::AppState;
use pulseterm_core::autologin::AutoLogin;
use pulseterm_core::model::Session;
use pulseterm_core::telnet::{encode_input, TelnetParser};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::tcp::{OwnedReadHalf, OwnedWriteHalf};
use tokio::net::TcpStream;
use tokio::sync::mpsc;

pub struct TelnetLink {
    pub rd: OwnedReadHalf,
    pub wr: OwnedWriteHalf,
    pub parser: TelnetParser,
}

/// Connect, arm login/enable automation from the vault and send the initial negotiation.
pub async fn open(app: &AppHandle, conn: &Connection, s: &Session, cols: u16, rows: u16) -> Result<TelnetLink, String> {
    conn.status("connecting", format!("Connecting to {}:{} (telnet)…", s.host, s.port));
    let stream = match tokio::time::timeout(Duration::from_secs(15), TcpStream::connect((s.host.as_str(), s.port))).await {
        Ok(Ok(st)) => st,
        Ok(Err(e)) => return Err(format!("{}: {e}", s.host)),
        Err(_) => return Err(format!("connection to {}:{} timed out", s.host, s.port)),
    };
    crate::ssh::configure_tcp_keepalive(&stream, s.keepalive_secs);
    arm_login(app, conn, s);
    let (rd, mut wr) = stream.into_split();
    let mut parser = TelnetParser::new("xterm-256color", cols, rows);
    wr.write_all(&parser.initial_negotiation()).await.map_err(|e| e.to_string())?;
    conn.status("connected", format!("Connected to {} (telnet)", s.host));
    Ok(TelnetLink { rd, wr, parser })
}

/// In-shell login (`Username:` / `Password:`) and `enable` from the session's credential.
pub fn arm_login(app: &AppHandle, conn: &Connection, s: &Session) {
    // Session credential, or the default credential inherited from its folder chain.
    let found = app.state::<AppState>().with_store(|st| {
        let ws = st.workspace()?;
        match ws.effective_credential_id(s) {
            Some(cid) => st.credential(&cid),
            None => Ok(None),
        }
    });
    if let Ok(Some(c)) = found {
        let user = if s.username.is_empty() { c.username.clone() } else { s.username.clone() };
        if let Some(pw) = c.password.as_ref() {
            conn.set_autologin(AutoLogin::new(user, pw.expose()));
        }
        conn.set_secrets(c.secrets());
        arm_autoenable(conn, s, Some(&c));
    }
    arm_inband_probe(conn, s);
}

pub async fn run(app: AppHandle, conn: Arc<Connection>, s: Session, cols: u16, rows: u16, mut rx: mpsc::UnboundedReceiver<ConnCmd>) {
    let TelnetLink { mut rd, mut wr, mut parser } = match open(&app, &conn, &s, cols, rows).await {
        Ok(l) => l,
        Err(e) => return fail(&conn, e),
    };

    let mut buf = vec![0u8; 16 * 1024];
    let outcome: Result<(bool, String), std::io::Error> = async {
        loop {
            tokio::select! {
                n = rd.read(&mut buf) => {
                    let n = n?;
                    if n == 0 {
                        return Ok((true, "connection closed by remote host".to_string()));
                    }
                    let parsed = parser.feed(&buf[..n]);
                    if !parsed.reply.is_empty() {
                        wr.write_all(&parsed.reply).await?;
                    }
                    if !parsed.data.is_empty() {
                        if let Some(reply) = conn.on_output(&parsed.data) {
                            wr.write_all(&encode_input(reply.as_bytes())).await?;
                        }
                    }
                }
                cmd = rx.recv() => match cmd {
                    Some(ConnCmd::Data(d)) => {
                        conn.cancel_inband_probe();
                        wr.write_all(&encode_input(&d)).await?;
                    }
                    Some(ConnCmd::Resize(c, r)) => {
                        if let Some(b) = parser.resize(c, r) {
                            wr.write_all(&b).await?;
                        }
                    }
                    Some(ConnCmd::Close) | None => {
                        let _ = wr.shutdown().await;
                        return Ok((true, "closed".to_string()));
                    }
                },
            }
        }
    }
    .await;

    match outcome {
        Ok((clean, reason)) => conn.closed(reason, clean, None),
        Err(e) => fail(&conn, e.to_string()),
    }
}

fn fail(conn: &Connection, msg: String) {
    conn.status("error", msg.clone());
    conn.closed(msg, false, None);
}
