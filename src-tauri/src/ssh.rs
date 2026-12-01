//! SSH client: algorithm preferences (modern + optional legacy), TOFU host key
//! verification, authentication chain, ProxyJump chains and the PTY shell loop.

use crate::connection::{ConnCmd, Connection};
use crate::error::{CmdError, CmdResult};
use crate::prompt;
use crate::state::AppState;
use pulseterm_core::autologin::AutoLogin;
use pulseterm_core::known_hosts::{randomart, randomart_title, HostKeyStatus};
use pulseterm_core::model::{AuthMethod, Credential, DeviceType, OsProfile, Session, SshProfile, Workspace};
use russh::client::{self, AuthResult, Handle, KeyboardInteractiveAuthResponse};
use russh::keys::{decode_secret_key, HashAlg, PrivateKeyWithHashAlg, PublicKey};
use russh::{cipher, kex, mac, ChannelMsg, Disconnect, MethodKind, MethodSet, Preferred};
use serde_json::json;
use std::borrow::Cow;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tokio::net::TcpStream;
use tokio::sync::mpsc;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_JUMPS: usize = 5;

pub struct ClientHandler {
    app: AppHandle,
    host: String,
    port: u16,
    interactive: bool,
}

impl client::Handler for ClientHandler {
    type Error = russh::Error;

    async fn check_server_key(&mut self, key: &PublicKey) -> Result<bool, Self::Error> {
        Ok(verify_host_key(&self.app, &self.host, self.port, key, self.interactive).await)
    }
}

/// An authenticated SSH connection plus the jump-host connections it tunnels through.
pub struct SshLink {
    pub handle: Handle<ClientHandler>,
    _jumps: Vec<Handle<ClientHandler>>,
}

/// TOFU: trusted → continue; unknown/changed → ask the user (changed = MITM warning).
/// A new key can be trusted permanently or for this connection only ("trust once").
async fn verify_host_key(app: &AppHandle, host: &str, port: u16, key: &PublicKey, interactive: bool) -> bool {
    let fingerprint = key.fingerprint(HashAlg::Sha256).to_string();
    let algorithm = key.algorithm().to_string();
    let state = app.state::<AppState>();
    let status = match state.with_store(|s| s.known_hosts()) {
        Ok(kh) => kh.check(host, port, &algorithm, &fingerprint),
        Err(_) => return false,
    };
    if status == HostKeyStatus::Trusted {
        let _ = state.with_store(|s| {
            let mut kh = s.known_hosts()?;
            kh.touch(host, port, pulseterm_core::now_unix());
            s.save_known_hosts(&kh)
        });
        return true;
    }
    if !interactive {
        // Unattended runs never trust a new or changed key on their own.
        log::warn!("host key for {host}:{port} not trusted; skipped in unattended mode");
        return false;
    }
    let art = randomart(&fingerprint, &randomart_title(&algorithm, rsa_bits(key))).unwrap_or_default();
    let payload = json!({
        "host": host, "port": port, "algorithm": algorithm, "fingerprint": fingerprint, "check": status, "randomart": art,
    });
    let answer = prompt::ask(app, "hostkey-prompt", payload).await;
    if !answer.accept {
        return false;
    }
    if answer.values.first().map(String::as_str) == Some("once") {
        log::info!("host key for {host}:{port} trusted for this connection only");
        return true;
    }
    state
        .with_store(|s| {
            let mut kh = s.known_hosts()?;
            kh.trust(host, port, &algorithm, &fingerprint, pulseterm_core::now_unix());
            s.save_known_hosts(&kh)
        })
        .is_ok()
}

/// Modulus size of an RSA host key (for the randomart title).
fn rsa_bits(key: &PublicKey) -> Option<u32> {
    let n = key.key_data().rsa()?.n.as_positive_bytes()?;
    let first = *n.first()?;
    Some(n.len() as u32 * 8 - first.leading_zeros())
}

fn ordered<T>(modern: Vec<T>, legacy: Vec<T>, profile: SshProfile) -> Vec<T> {
    match profile {
        SshProfile::Modern => modern,
        SshProfile::Compatible => modern.into_iter().chain(legacy).collect(),
        SshProfile::Legacy => legacy.into_iter().chain(modern).collect(),
    }
}

/// Algorithm preferences per profile. `Compatible` appends legacy algorithms after the
/// modern ones — negotiation picks the first client preference the server supports, so a
/// modern server is never downgraded. `Legacy` puts them first for gear that misbehaves
/// when offered modern algorithms first.
pub fn preferred(profile: SshProfile) -> Preferred {
    use russh::keys::{Algorithm, EcdsaCurve};
    let mut kexes = ordered(
        vec![
            kex::CURVE25519,
            kex::CURVE25519_PRE_RFC_8731,
            kex::ECDH_SHA2_NISTP256,
            kex::ECDH_SHA2_NISTP384,
            kex::ECDH_SHA2_NISTP521,
            kex::DH_GEX_SHA256,
            kex::DH_G16_SHA512,
            kex::DH_G14_SHA256,
        ],
        vec![kex::DH_G14_SHA1, kex::DH_GEX_SHA1, kex::DH_G1_SHA1],
        profile,
    );
    kexes.extend([kex::EXTENSION_SUPPORT_AS_CLIENT, kex::EXTENSION_OPENSSH_STRICT_KEX_AS_CLIENT]);
    let keys = ordered(
        vec![
            Algorithm::Ed25519,
            Algorithm::Ecdsa { curve: EcdsaCurve::NistP256 },
            Algorithm::Ecdsa { curve: EcdsaCurve::NistP384 },
            Algorithm::Ecdsa { curve: EcdsaCurve::NistP521 },
            Algorithm::Rsa { hash: Some(HashAlg::Sha512) },
            Algorithm::Rsa { hash: Some(HashAlg::Sha256) },
        ],
        vec![Algorithm::Rsa { hash: None }], // ssh-rsa (SHA-1)
        profile,
    );
    let ciphers = ordered(
        vec![cipher::CHACHA20_POLY1305, cipher::AES_256_GCM, cipher::AES_256_CTR, cipher::AES_192_CTR, cipher::AES_128_CTR],
        vec![cipher::AES_256_CBC, cipher::AES_192_CBC, cipher::AES_128_CBC, cipher::TRIPLE_DES_CBC],
        profile,
    );
    let macs = ordered(
        vec![mac::HMAC_SHA512_ETM, mac::HMAC_SHA256_ETM, mac::HMAC_SHA512, mac::HMAC_SHA256],
        vec![mac::HMAC_SHA1_ETM, mac::HMAC_SHA1],
        profile,
    );
    Preferred {
        kex: Cow::Owned(kexes),
        key: Cow::Owned(keys),
        cipher: Cow::Owned(ciphers),
        mac: Cow::Owned(macs),
        ..Preferred::default()
    }
}

/// Classic Cisco IOS / NX-OS / KT-NOS and many network switch SSH servers do not support
/// OpenSSH's `SSH_MSG_GLOBAL_REQUEST("keepalive@openssh.com")` and either drop the session
/// immediately or fail to reply, causing russh to disconnect after 30-60 seconds.
/// Those devices use OS-level TCP `SO_KEEPALIVE` instead.
pub(crate) fn supports_ssh_global_keepalive(s: &Session) -> bool {
    match s.os_profile {
        OsProfile::CiscoIos | OsProfile::CiscoNxos | OsProfile::KtNos => false,
        OsProfile::Linux | OsProfile::Mikrotik => true,
        OsProfile::Generic => matches!(s.device_type, DeviceType::LinuxServer | DeviceType::Mikrotik),
    }
}

/// Enable `TCP_NODELAY` and OS-level TCP `SO_KEEPALIVE` on a connected TCP stream so idle
/// sessions survive NAT/firewall timeouts without sending unsupported SSH global requests.
pub(crate) fn configure_tcp_keepalive(stream: &TcpStream, keepalive_secs: u32) {
    let _ = stream.set_nodelay(true);
    if keepalive_secs > 0 {
        let ka = socket2::TcpKeepalive::new()
            .with_time(Duration::from_secs(keepalive_secs as u64))
            .with_interval(Duration::from_secs(10));
        let _ = socket2::SockRef::from(stream).set_tcp_keepalive(&ka);
    }
}

fn config(s: &Session) -> Arc<client::Config> {
    let keepalive_interval = if s.keepalive_secs > 0 && supports_ssh_global_keepalive(s) {
        Some(Duration::from_secs(s.keepalive_secs as u64))
    } else {
        None
    };
    Arc::new(client::Config {
        preferred: preferred(s.effective_ssh_profile()),
        keepalive_interval,
        keepalive_max: 3,
        inactivity_timeout: None,
        ..Default::default()
    })
}

/// The session's credential, or the one inherited from its folder chain.
pub fn credential_for(app: &AppHandle, s: &Session, ws: &Workspace) -> CmdResult<Option<Credential>> {
    let Some(cid) = ws.effective_credential_id(s) else { return Ok(None) };
    app.state::<AppState>().with_store(|st| st.credential(&cid))
}

/// Ask the user one or more questions in a single dialog.
async fn ask_many(app: &AppHandle, conn: &Connection, title: &str, instructions: &str, prompts: &[(&str, bool)]) -> CmdResult<Vec<String>> {
    if !conn.interactive {
        let what = prompts.iter().map(|p| p.0).collect::<Vec<_>>().join(", ");
        return Err(CmdError::new("auth_needed", format!("{title}: {what} not stored in the vault (unattended run)")));
    }
    let ui: Vec<_> = prompts.iter().map(|(p, echo)| json!({ "prompt": p, "echo": echo })).collect();
    let answer = prompt::ask(app, "auth-prompt", json!({ "connId": conn.id, "title": title, "instructions": instructions, "prompts": ui })).await;
    if !answer.accept || answer.values.len() < prompts.len() {
        return Err(CmdError::new("auth_cancelled", "authentication cancelled"));
    }
    Ok(answer.values)
}

async fn ask_secret(app: &AppHandle, conn: &Connection, title: &str, label: &str, echo: bool) -> CmdResult<String> {
    Ok(ask_many(app, conn, title, "", &[(label, echo)]).await?.remove(0))
}

/// Returns `true` on success.
async fn keyboard_interactive(
    app: &AppHandle,
    conn: &Connection,
    h: &mut Handle<ClientHandler>,
    user: &str,
    password: Option<&str>,
    title: &str,
) -> CmdResult<bool> {
    let mut resp = h.authenticate_keyboard_interactive_start(user.to_owned(), None::<String>).await?;
    let mut used_password = false;
    for _ in 0..6 {
        match resp {
            KeyboardInteractiveAuthResponse::Success => return Ok(true),
            KeyboardInteractiveAuthResponse::Failure { .. } => return Ok(false),
            KeyboardInteractiveAuthResponse::InfoRequest { name, instructions, prompts } => {
                let all_password = !prompts.is_empty()
                    && prompts.iter().all(|p| !p.echo && p.prompt.to_ascii_lowercase().contains("pass"));
                let answers = if prompts.is_empty() {
                    vec![]
                } else if all_password && password.is_some() && !used_password {
                    used_password = true;
                    prompts.iter().map(|_| password.unwrap_or_default().to_owned()).collect()
                } else {
                    let qs: Vec<(&str, bool)> = prompts.iter().map(|p| (p.prompt.as_str(), p.echo)).collect();
                    let t = if name.is_empty() { title.to_owned() } else { name.clone() };
                    ask_many(app, conn, &t, &instructions, &qs).await?
                };
                resp = h.authenticate_keyboard_interactive_respond(answers).await?;
            }
        }
    }
    Ok(false)
}

/// Password / keyboard-interactive with up to three attempts: a rejected or missing
/// password is asked again (interactive sessions only), and the method is picked from
/// what the server actually offers.
#[allow(clippy::too_many_arguments)]
async fn password_auth(
    app: &AppHandle,
    conn: &Connection,
    h: &mut Handle<ClientHandler>,
    method: AuthMethod,
    user: &str,
    title: &str,
    password: &mut Option<String>,
    secrets: &mut Vec<String>,
    mut methods: MethodSet,
) -> CmdResult<bool> {
    for attempt in 0..3u8 {
        let need_prompt = attempt > 0 || (password.is_none() && method != AuthMethod::KeyboardInteractive);
        if need_prompt {
            if !conn.interactive {
                break;
            }
            let instr = if attempt == 0 { String::new() } else { format!("Access denied — try again (attempt {} of 3)", attempt + 1) };
            let p = ask_many(app, conn, title, &instr, &[("Password:", false)]).await?.remove(0);
            if p.is_empty() {
                return Err(CmdError::new("auth_cancelled", "authentication cancelled"));
            }
            secrets.push(p.clone());
            *password = Some(p);
        }
        let kbd_only = methods.contains(&MethodKind::KeyboardInteractive) && !methods.contains(&MethodKind::Password);
        if method == AuthMethod::KeyboardInteractive || kbd_only || password.is_none() {
            if keyboard_interactive(app, conn, h, user, password.as_deref(), title).await? {
                return Ok(true);
            }
            continue;
        }
        let pw = password.clone().unwrap_or_default();
        match h.authenticate_password(user.to_owned(), pw.clone()).await? {
            AuthResult::Success => return Ok(true),
            AuthResult::Failure { remaining_methods, .. } => {
                if !remaining_methods.contains(&MethodKind::Password) && remaining_methods.contains(&MethodKind::KeyboardInteractive) {
                    // Many network devices only accept the password through keyboard-interactive.
                    if keyboard_interactive(app, conn, h, user, Some(&pw), title).await? {
                        return Ok(true);
                    }
                }
                methods = remaining_methods;
            }
        }
    }
    Ok(false)
}

async fn authenticate(app: &AppHandle, conn: &Connection, h: &mut Handle<ClientHandler>, s: &Session, ws: &Workspace) -> CmdResult<()> {
    let cred = credential_for(app, s, ws)?;
    let host_title = format!("{}:{}", s.host, s.port);
    let mut user = if !s.username.is_empty() {
        s.username.clone()
    } else {
        cred.as_ref().map(|c| c.username.clone()).unwrap_or_default()
    };
    let mut password: Option<String> = cred.as_ref().and_then(|c| c.password.as_ref()).map(|p| p.expose().to_owned());
    let mut secrets = cred.as_ref().map(|c| c.secrets()).unwrap_or_default();

    if user.trim().is_empty() {
        // One dialog for username (and password, when one will be needed) — never send an
        // empty user name (Cisco IOS drops the connection).
        let ask_pw = s.auth_method == AuthMethod::Password && password.is_none();
        let qs: Vec<(&str, bool)> = if ask_pw { vec![("Username:", true), ("Password:", false)] } else { vec![("Username:", true)] };
        let a = ask_many(app, conn, &format!("Login — {host_title}"), "", &qs).await?;
        user = a[0].trim().to_owned();
        if user.is_empty() {
            return Err(CmdError::new("auth_cancelled", "authentication cancelled"));
        }
        if let Some(p) = a.get(1).filter(|p| !p.is_empty()) {
            secrets.push(p.clone());
            password = Some(p.clone());
        }
    }
    let title = format!("{user}@{host_title}");

    // Probe with `none` first: learns which methods the server accepts without spending a
    // failed attempt (AAA / TACACS lock-outs) and succeeds outright on devices that log in
    // inside the shell (KT-NOS and other industrial switches).
    let methods = match h.authenticate_none(user.clone()).await {
        Ok(AuthResult::Success) => None,
        Ok(AuthResult::Failure { remaining_methods, .. }) => Some(remaining_methods),
        Err(e) => return Err(CmdError::new("auth", format!("{host_title} closed the connection before authentication ({e}) — check the user name or SSH ACL"))),
    };

    let ok = match methods {
        None => true,
        Some(methods) => match s.auth_method {
            AuthMethod::PublicKey => {
                let c = cred.as_ref().ok_or_else(|| CmdError::new("auth", "public-key auth needs a credential with a private key"))?;
                let key_text = c
                    .private_key
                    .as_ref()
                    .ok_or_else(|| CmdError::new("auth", "credential has no private key"))?
                    .expose()
                    .to_owned();
                let pass = c.passphrase.as_ref().map(|p| p.expose().to_owned());
                let key = match decode_secret_key(&key_text, pass.as_deref()) {
                    Ok(k) => k,
                    Err(_) if pass.is_none() => {
                        let p = ask_secret(app, conn, &title, "Key passphrase:", false).await?;
                        decode_secret_key(&key_text, Some(&p))?
                    }
                    Err(e) => return Err(e.into()),
                };
                let hash = h.best_supported_rsa_hash().await?.flatten();
                let ok = h
                    .authenticate_publickey(user.clone(), PrivateKeyWithHashAlg::new(Arc::new(key), hash))
                    .await?
                    .success();
                if ok {
                    true
                } else if password.is_some() {
                    password_auth(app, conn, h, AuthMethod::Password, &user, &title, &mut password, &mut secrets, methods).await?
                } else {
                    false
                }
            }
            m => password_auth(app, conn, h, m, &user, &title, &mut password, &mut secrets, methods).await?,
        },
    };

    if ok && s.auth_method == AuthMethod::PtyInteractive {
        if let Some(pw) = password.clone() {
            conn.set_autologin(AutoLogin::new(user.clone(), pw));
        }
    }
    conn.set_secrets(secrets);
    crate::connection::arm_autoenable(conn, s, cred.as_ref());
    crate::connection::arm_inband_probe(conn, s);
    if ok {
        Ok(())
    } else {
        Err(CmdError::new("auth_failed", format!("authentication failed for {title}")))
    }
}

fn hop_chain(target: &Session, ws: &Workspace) -> CmdResult<Vec<Session>> {
    let mut chain = vec![target.clone()];
    let mut cur = target.jump_host_id.clone();
    while let Some(jid) = cur {
        if chain.len() > MAX_JUMPS {
            return Err(CmdError::new("jump", "too many jump hosts"));
        }
        let j = ws
            .sessions
            .iter()
            .find(|s| s.id == jid)
            .ok_or_else(|| CmdError::new("jump", "jump host session not found"))?;
        if chain.iter().any(|s| s.id == j.id) {
            return Err(CmdError::new("jump", "jump host loop detected"));
        }
        chain.push(j.clone());
        cur = j.jump_host_id.clone();
    }
    chain.reverse();
    Ok(chain)
}

fn friendly(e: russh::Error, host: &str) -> CmdError {
    match e {
        russh::Error::UnknownKey => CmdError::new("hostkey_rejected", format!("host key for {host} was not accepted")),
        russh::Error::NoCommonAlgo { .. } => {
            CmdError::new("no_common_algo", format!("{e} — enable 'Legacy algorithms' for {host}"))
        }
        other => CmdError::new("ssh", format!("{host}: {other}")),
    }
}

pub async fn connect(app: &AppHandle, conn: &Connection, target: &Session, ws: &Workspace) -> CmdResult<SshLink> {
    let chain = hop_chain(target, ws)?;
    let mut handles: Vec<Handle<ClientHandler>> = Vec::new();
    for (i, hop) in chain.iter().enumerate() {
        let via = if i > 0 { format!(" via {}", chain[i - 1].host) } else { String::new() };
        conn.status("connecting", format!("Connecting to {}:{}{via}…", hop.host, hop.port));
        if hop.protocol != pulseterm_core::model::Protocol::Ssh {
            return Err(CmdError::new("jump", format!("jump host '{}' is not an SSH session", hop.name)));
        }
        let handler = ClientHandler { app: app.clone(), host: hop.host.clone(), port: hop.port, interactive: conn.interactive };
        let cfg = config(hop);
        let mut h = match handles.last() {
            Some(prev) => {
                let ch = prev.channel_open_direct_tcpip(hop.host.clone(), hop.port as u32, "127.0.0.1", 0).await?;
                client::connect_stream(cfg, ch.into_stream(), handler).await.map_err(|e| friendly(e, &hop.host))?
            }
            None => {
                let stream = tokio::time::timeout(CONNECT_TIMEOUT, TcpStream::connect((hop.host.as_str(), hop.port)))
                    .await
                    .map_err(|_| CmdError::new("timeout", format!("connection to {}:{} timed out", hop.host, hop.port)))?
                    .map_err(|e| CmdError::new("ssh", format!("{}: {e}", hop.host)))?;
                configure_tcp_keepalive(&stream, hop.keepalive_secs);
                tokio::time::timeout(CONNECT_TIMEOUT, client::connect_stream(cfg, stream, handler))
                    .await
                    .map_err(|_| CmdError::new("timeout", format!("SSH handshake with {}:{} timed out", hop.host, hop.port)))?
                    .map_err(|e| friendly(e, &hop.host))?
            }
        };
        conn.status("authenticating", format!("Authenticating to {}…", hop.host));
        authenticate(app, conn, &mut h, hop, ws).await?;
        handles.push(h);
    }
    let handle = handles.pop().ok_or_else(|| CmdError::new("ssh", "empty hop chain"))?;
    Ok(SshLink { handle, _jumps: handles })
}

/// Connect, open a PTY shell and pump data until either side closes.
pub async fn run(app: AppHandle, conn: Arc<Connection>, session: Session, ws: Workspace, cols: u16, rows: u16, mut rx: mpsc::UnboundedReceiver<ConnCmd>) {
    let link = match connect(&app, &conn, &session, &ws).await {
        Ok(l) => Arc::new(l),
        Err(e) => {
            conn.status("error", e.message.clone());
            conn.closed(e.message, false, None);
            return;
        }
    };
    *conn.ssh.lock().await = Some(link.clone());

    let result: CmdResult<(bool, Option<u32>, String)> = async {
        let mut ch = link.handle.channel_open_session().await?;
        ch.request_pty(false, "xterm-256color", cols as u32, rows as u32, 0, 0, &[]).await?;
        ch.request_shell(false).await?;
        conn.status("connected", format!("Connected to {}", session.host));
        tokio::spawn(probe_remote_telemetry(link.clone(), conn.clone(), session.clone()));
        let mut exit_status = None;
        loop {
            tokio::select! {
                msg = ch.wait() => match msg {
                    Some(ChannelMsg::Data { ref data }) => {
                        if let Some(reply) = conn.on_output(data) {
                            ch.data(reply.as_bytes()).await?;
                        }
                    }
                    Some(ChannelMsg::ExtendedData { ref data, .. }) => {
                        conn.on_output(data);
                    }
                    Some(ChannelMsg::ExitStatus { exit_status: code }) => exit_status = Some(code),
                    Some(ChannelMsg::Close) => return Ok((true, exit_status, "session ended".to_string())),
                    Some(ChannelMsg::Eof) => {}
                    Some(_) => {}
                    None => {
                        // Channel gone without Close: clean only if we saw an exit status.
                        let clean = exit_status.is_some();
                        return Ok((clean, exit_status, if clean { "session ended".into() } else { "connection lost".into() }));
                    }
                },
                cmd = rx.recv() => match cmd {
                    Some(ConnCmd::Data(bytes)) => {
                        conn.cancel_inband_probe();
                        ch.data(&bytes[..]).await?;
                    }
                    Some(ConnCmd::Resize(c, r)) => ch.window_change(c as u32, r as u32, 0, 0).await?,
                    Some(ConnCmd::Close) | None => {
                        let _ = ch.close().await;
                        return Ok((true, None, "closed".to_string()));
                    }
                },
            }
        }
    }
    .await;

    let _ = link.handle.disconnect(Disconnect::ByApplication, "bye", "en").await;
    match result {
        Ok((clean, code, reason)) => conn.closed(reason, clean, code),
        Err(e) => {
            conn.status("error", e.message.clone());
            conn.closed(e.message, false, None);
        }
    }
}

/// Execute a single non-interactive command over an auxiliary SSH exec channel.
/// Never touches the user's interactive PTY shell; times out cleanly if unsupported.
async fn exec_probe_cmd(link: &SshLink, cmd: &str, timeout_secs: u64) -> Option<String> {
    let run = async {
        let mut ch = link.handle.channel_open_session().await.ok()?;
        ch.exec(true, cmd.as_bytes()).await.ok()?;
        let mut buf: Vec<u8> = Vec::with_capacity(2048);
        while let Some(msg) = ch.wait().await {
            match msg {
                ChannelMsg::Data { ref data } | ChannelMsg::ExtendedData { ref data, .. } => {
                    buf.extend_from_slice(data);
                    if buf.len() >= 6144 {
                        break;
                    }
                }
                ChannelMsg::Eof | ChannelMsg::Close => break,
                _ => {}
            }
        }
        let _ = ch.close().await;
        if buf.is_empty() {
            None
        } else {
            Some(String::from_utf8_lossy(&buf).into_owned())
        }
    };
    tokio::time::timeout(Duration::from_secs(timeout_secs), run).await.ok().flatten()
}

/// Silently gather OS type, version, uptime, CPU, RAM and Disk over a separate SSH exec channel
/// so the Status Bar immediately shows real version & telemetry without cluttering the terminal.
async fn probe_remote_telemetry(link: Arc<SshLink>, conn: Arc<Connection>, session: Session) {
    // Give the interactive shell a tiny head start so login feels instantaneous.
    tokio::time::sleep(Duration::from_millis(250)).await;

    const LINUX_PROBE: &str =
        "sh -c 'cat /etc/os-release 2>/dev/null; uname -sr 2>/dev/null; uptime 2>/dev/null; free -m 2>/dev/null; df -BG / 2>/dev/null'";
    const CISCO_PROBE: &str = "show version";
    const MIKROTIK_PROBE: &str = "/system resource print";

    let primary_cmd = match session.os_profile {
        OsProfile::Mikrotik => MIKROTIK_PROBE,
        // Cisco & KT-NOS switches are probed via Connection's silent in-band PTY probe
        // because classic IOS rejects secondary SSH exec channels.
        OsProfile::CiscoIos | OsProfile::CiscoNxos | OsProfile::KtNos => return,
        OsProfile::Linux => LINUX_PROBE,
        OsProfile::Generic => match session.device_type {
            DeviceType::Mikrotik => MIKROTIK_PROBE,
            DeviceType::Core | DeviceType::Distribution | DeviceType::Access | DeviceType::Industrial => return,
            _ => LINUX_PROBE,
        },
    };

    if let Some(out) = exec_probe_cmd(&link, primary_cmd, 4).await {
        let lower = out.to_ascii_lowercase();
        // Auto-fallback if a switch was saved as Generic/Other and rejected the Linux sh probe
        if primary_cmd == LINUX_PROBE && (lower.contains("invalid input") || lower.contains("unknown command") || lower.contains("syntax error")) {
            if let Some(cisco_out) = exec_probe_cmd(&link, CISCO_PROBE, 4).await {
                conn.telemetry(cisco_out);
                return;
            }
        } else if primary_cmd == LINUX_PROBE && lower.contains("bad command name") {
            if let Some(mt_out) = exec_probe_cmd(&link, MIKROTIK_PROBE, 4).await {
                conn.telemetry(mt_out);
                return;
            }
        }
        conn.telemetry(out);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn algorithm_profiles() {
        let pos = |v: &[kex::Name], n: kex::Name| v.iter().position(|x| *x == n);
        let modern = preferred(SshProfile::Modern);
        assert_eq!(pos(&modern.kex, kex::DH_G14_SHA1), None);
        assert!(!modern.cipher.contains(&cipher::AES_128_CBC));
        let compat = preferred(SshProfile::Compatible);
        assert!(pos(&compat.kex, kex::CURVE25519) < pos(&compat.kex, kex::DH_G14_SHA1), "modern first");
        assert!(compat.cipher.contains(&cipher::AES_128_CBC));
        assert!(compat.key.contains(&russh::keys::Algorithm::Rsa { hash: None }));
        let legacy = preferred(SshProfile::Legacy);
        assert_eq!(legacy.kex[0], kex::DH_G14_SHA1, "legacy first");
        assert_eq!(legacy.cipher[0], cipher::AES_256_CBC);
        // Strict-kex / ext-info markers are always last and present.
        assert_eq!(legacy.kex.last(), Some(&kex::EXTENSION_OPENSSH_STRICT_KEX_AS_CLIENT));
    }

    #[test]
    fn hop_chain_detects_loops() {
        let a = Session { id: "a".into(), host: "a".into(), jump_host_id: Some("b".into()), ..Default::default() };
        let b = Session { id: "b".into(), host: "b".into(), jump_host_id: Some("a".into()), ..Default::default() };
        let ws = Workspace { sessions: vec![a.clone(), b], ..Default::default() };
        assert!(hop_chain(&a, &ws).is_err());
        let c = Session { id: "c".into(), host: "c".into(), ..Default::default() };
        let d = Session { id: "d".into(), host: "d".into(), jump_host_id: Some("c".into()), ..Default::default() };
        let ws = Workspace { sessions: vec![c, d.clone()], ..Default::default() };
        let chain = hop_chain(&d, &ws).unwrap();
        assert_eq!(chain.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(), vec!["c", "d"]);
    }

    #[test]
    fn cisco_disables_ssh_global_keepalive_to_prevent_30s_disconnect() {
        let cisco = Session { os_profile: OsProfile::CiscoIos, keepalive_secs: 30, ..Default::default() };
        assert!(!supports_ssh_global_keepalive(&cisco));
        assert_eq!(config(&cisco).keepalive_interval, None);

        let generic_switch = Session {
            os_profile: OsProfile::Generic,
            device_type: DeviceType::Access,
            keepalive_secs: 30,
            ..Default::default()
        };
        assert!(!supports_ssh_global_keepalive(&generic_switch));
        assert_eq!(config(&generic_switch).keepalive_interval, None);

        let linux = Session { os_profile: OsProfile::Linux, keepalive_secs: 30, ..Default::default() };
        assert!(supports_ssh_global_keepalive(&linux));
        assert_eq!(config(&linux).keepalive_interval, Some(Duration::from_secs(30)));
    }
}
