//! OpenSSH `~/.ssh/config` importer.
//!
//! Supports `Host` blocks (wildcard patterns are skipped but `Host *` provides
//! defaults), `HostName`, `Port`, `User`, `IdentityFile` and `ProxyJump`
//! (including chains `a,b` and inline `user@host:port` hops). `Match` blocks are ignored.

use super::finish_session;
use crate::merge::{ImportBundle, KeyFileRef};
use crate::model::{AuthMethod, Protocol, Session, Workspace};
use crate::Result;
use std::collections::HashMap;

#[derive(Default, Clone)]
struct Block {
    aliases: Vec<String>,
    wildcard_all: bool,
    host_name: Option<String>,
    port: Option<u16>,
    user: Option<String>,
    identity: Option<String>,
    proxy_jump: Option<String>,
}

fn split_kv(line: &str) -> Option<(String, String)> {
    let line = line.trim();
    let idx = line.find(|c: char| c.is_whitespace() || c == '=')?;
    let key = line[..idx].to_ascii_lowercase();
    let rest = line[idx..].trim_start_matches(|c: char| c.is_whitespace() || c == '=').trim();
    let value = rest.trim_matches('"').to_owned();
    Some((key, value))
}

/// Parse `[user@]host[:port]`.
fn parse_hop(hop: &str) -> (Option<String>, String, Option<u16>) {
    let (user, rest) = match hop.rsplit_once('@') {
        Some((u, r)) => (Some(u.to_owned()), r),
        None => (None, hop),
    };
    if let Some(inner) = rest.strip_prefix('[') {
        if let Some((h, p)) = inner.split_once("]:") {
            return (user, h.to_owned(), p.parse().ok());
        }
        return (user, inner.trim_end_matches(']').to_owned(), None);
    }
    match rest.rsplit_once(':') {
        Some((h, p)) if !h.contains(':') => (user, h.to_owned(), p.parse().ok()),
        _ => (user, rest.to_owned(), None),
    }
}

pub fn parse(text: &str) -> Result<ImportBundle> {
    let mut blocks: Vec<Block> = Vec::new();
    let mut cur: Option<Block> = None;
    let mut defaults = Block::default();
    let mut in_match = false;

    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = split_kv(line) else { continue };
        match key.as_str() {
            "host" => {
                in_match = false;
                if let Some(b) = cur.take() {
                    blocks.push(b);
                }
                let pats: Vec<String> = value.split_whitespace().map(str::to_owned).collect();
                let wildcard_all = pats.iter().any(|p| p == "*");
                let aliases = pats.into_iter().filter(|p| !p.contains(['*', '?', '!'])).collect();
                cur = Some(Block { aliases, wildcard_all, ..Default::default() });
            }
            "match" => {
                if let Some(b) = cur.take() {
                    blocks.push(b);
                }
                in_match = true;
            }
            _ if in_match => {}
            _ => {
                let target = cur.as_mut().unwrap_or(&mut defaults);
                // First obtained value wins (OpenSSH semantics).
                match key.as_str() {
                    "hostname" if target.host_name.is_none() => target.host_name = Some(value),
                    "port" if target.port.is_none() => target.port = value.parse().ok(),
                    "user" if target.user.is_none() => target.user = Some(value),
                    "identityfile" if target.identity.is_none() => target.identity = Some(value),
                    "proxyjump" if target.proxy_jump.is_none() && !value.eq_ignore_ascii_case("none") => {
                        target.proxy_jump = Some(value)
                    }
                    _ => {}
                }
            }
        }
    }
    if let Some(b) = cur.take() {
        blocks.push(b);
    }
    // `Host *` blocks act as defaults for everyone.
    for b in blocks.iter().filter(|b| b.wildcard_all) {
        if defaults.port.is_none() {
            defaults.port = b.port;
        }
        if defaults.user.is_none() {
            defaults.user = b.user.clone();
        }
        if defaults.identity.is_none() {
            defaults.identity = b.identity.clone();
        }
    }

    let mut ws = Workspace::default();
    let mut key_files = Vec::new();
    let mut warnings = Vec::new();
    let mut by_alias: HashMap<String, String> = HashMap::new();
    let mut pending_jumps: Vec<(String, String)> = Vec::new(); // (session id, ProxyJump value)
    let folder = vec!["SSH Config".to_string()];

    for b in &blocks {
        for alias in &b.aliases {
            let host = b.host_name.clone().unwrap_or_else(|| alias.clone()).replace("%h", alias);
            let identity = b.identity.clone().or_else(|| defaults.identity.clone());
            let s = Session {
                name: alias.clone(),
                host,
                port: b.port.or(defaults.port).unwrap_or(22),
                protocol: Protocol::Ssh,
                username: b.user.clone().or_else(|| defaults.user.clone()).unwrap_or_default(),
                ..Default::default()
            };
            let mut s = finish_session(&mut ws, s, &folder);
            if let Some(id) = identity {
                s.auth_method = AuthMethod::PublicKey;
                key_files.push(KeyFileRef { session_id: s.id.clone(), path: id });
            }
            by_alias.insert(alias.to_ascii_lowercase(), s.id.clone());
            if let Some(j) = &b.proxy_jump {
                pending_jumps.push((s.id.clone(), j.clone()));
            }
            ws.sessions.push(s);
        }
    }

    // Resolve ProxyJump chains: "a,b" means target → b → a.
    for (sid, value) in pending_jumps {
        let mut prev: Option<String> = None;
        for hop in value.split(',').map(str::trim).filter(|h| !h.is_empty()) {
            let hop_id = match by_alias.get(&hop.to_ascii_lowercase()) {
                Some(id) => id.clone(),
                None => {
                    let (user, host, port) = parse_hop(hop);
                    let s = Session {
                        name: format!("jump {host}"),
                        host,
                        port: port.unwrap_or(22),
                        username: user.unwrap_or_default(),
                        ..Default::default()
                    };
                    let s = finish_session(&mut ws, s, &folder);
                    let id = s.id.clone();
                    by_alias.insert(hop.to_ascii_lowercase(), id.clone());
                    ws.sessions.push(s);
                    id
                }
            };
            if let Some(p) = &prev {
                if let Some(h) = ws.sessions.iter_mut().find(|s| s.id == hop_id) {
                    if h.jump_host_id.is_none() && &h.id != p {
                        h.jump_host_id = Some(p.clone());
                    }
                }
            }
            prev = Some(hop_id);
        }
        if let Some(last) = prev {
            if last != sid {
                if let Some(t) = ws.sessions.iter_mut().find(|s| s.id == sid) {
                    t.jump_host_id = Some(last);
                }
            } else {
                warnings.push("ProxyJump points to itself, ignored".into());
            }
        }
    }

    Ok(ImportBundle { source: "OpenSSH config".into(), workspace: ws, warnings, key_files, ..Default::default() })
}

#[cfg(test)]
mod tests {
    use super::*;

    const CFG: &str = r#"
# global
User deploy

Host bastion
    HostName bastion.example.com
    Port 2200
    IdentityFile ~/.ssh/id_ed25519

Host web01 web01-alias
    HostName 10.1.0.11
    ProxyJump bastion

Host db01
    HostName=10.1.0.21
    User postgres
    ProxyJump bastion,admin@[10.9.9.9]:2222

Host *.internal
    User nobody

Match host foo
    User shouldnotapply

Host *
    Port 2022
"#;

    #[test]
    fn parses_hosts_defaults_and_jumps() {
        let b = parse(CFG).unwrap();
        let ws = &b.workspace;
        let get = |n: &str| ws.sessions.iter().find(|s| s.name == n).unwrap();
        let bastion = get("bastion");
        assert_eq!((bastion.host.as_str(), bastion.port, bastion.username.as_str()), ("bastion.example.com", 2200, "deploy"));
        assert_eq!(bastion.auth_method, AuthMethod::PublicKey);
        assert_eq!(b.key_files.len(), 1);

        let web = get("web01");
        assert_eq!(web.port, 2022, "Host * default");
        assert_eq!(web.jump_host_id.as_deref(), Some(bastion.id.as_str()));
        assert!(ws.sessions.iter().any(|s| s.name == "web01-alias"));

        let db = get("db01");
        assert_eq!(db.username, "postgres");
        let hop2 = ws.sessions.iter().find(|s| s.host == "10.9.9.9").unwrap();
        assert_eq!((hop2.port, hop2.username.as_str()), (2222, "admin"));
        assert_eq!(db.jump_host_id.as_deref(), Some(hop2.id.as_str()));
        assert_eq!(hop2.jump_host_id.as_deref(), Some(bastion.id.as_str()));

        assert!(!ws.sessions.iter().any(|s| s.username == "shouldnotapply" || s.username == "nobody"));
        assert_eq!(ws.folder_path(web.folder_id.as_deref()), vec!["SSH Config"]);
    }

    #[test]
    fn hop_parsing() {
        assert_eq!(parse_hop("u@h:2"), (Some("u".into()), "h".into(), Some(2)));
        assert_eq!(parse_hop("h"), (None, "h".into(), None));
        assert_eq!(parse_hop("[::1]:22"), (None, "::1".into(), Some(22)));
    }
}
