//! CSV and JSON importers.
//!
//! CSV: header row required; column names are matched case-insensitively with
//! common aliases (`ip`/`address`/`hostname` → host, `group`/`path` → folder …).
//! Folder paths use `/` or `\`. Tags are `;`-separated.
//!
//! JSON: a PulseTerm plain export, a bare `Workspace`, or an array of flat host
//! objects using the same keys as the CSV columns.

use super::finish_session;
use crate::merge::ImportBundle;
use crate::model::{AuthMethod, DeviceType, OsProfile, Protocol, Session, Workspace};
use crate::{Error, Result};
use std::collections::HashMap;

fn canonical(col: &str) -> &'static str {
    match col.trim().to_ascii_lowercase().replace([' ', '-'], "_").as_str() {
        "name" | "label" | "session" | "title" => "name",
        "host" | "ip" | "address" | "hostname" | "ip_address" => "host",
        "port" => "port",
        "protocol" | "proto" => "protocol",
        "username" | "user" | "login" => "username",
        "folder" | "group" | "path" | "folder_path" => "folder",
        "device_type" | "type" | "device" | "category" => "device_type",
        "os_profile" | "os" | "platform" => "os_profile",
        "description" | "desc" | "location" | "comment" => "description",
        "unit" | "department" => "unit",
        "floor" => "floor",
        "role" => "role",
        "tags" | "tag" => "tags",
        "auth_method" | "auth" => "auth_method",
        "legacy_algorithms" | "legacy" => "legacy_algorithms",
        "jump_host" | "jump" | "proxyjump" | "proxy_jump" => "jump_host",
        _ => "",
    }
}

fn parse_bool(s: &str) -> Option<bool> {
    match s.trim().to_ascii_lowercase().as_str() {
        "true" | "yes" | "1" | "y" => Some(true),
        "false" | "no" | "0" | "n" => Some(false),
        _ => None,
    }
}

fn parse_auth(s: &str) -> Option<AuthMethod> {
    match s.trim().to_ascii_lowercase().replace(['-', ' '], "_").as_str() {
        "password" => Some(AuthMethod::Password),
        "public_key" | "publickey" | "key" => Some(AuthMethod::PublicKey),
        "keyboard_interactive" | "kbdint" => Some(AuthMethod::KeyboardInteractive),
        "pty_interactive" | "pty" => Some(AuthMethod::PtyInteractive),
        _ => None,
    }
}

/// Build sessions from flat key/value rows.
fn from_rows(rows: Vec<HashMap<&'static str, String>>, source: &str) -> Result<ImportBundle> {
    let mut ws = Workspace::default();
    let mut warnings = Vec::new();
    let mut jumps: Vec<(String, String)> = Vec::new();
    for (i, row) in rows.into_iter().enumerate() {
        let get = |k: &str| row.get(k).map(|s| s.trim().to_owned()).unwrap_or_default();
        let host = get("host");
        if host.is_empty() {
            warnings.push(format!("row {}: no host, skipped", i + 1));
            continue;
        }
        let protocol = Protocol::parse(&get("protocol")).unwrap_or_default();
        let port = match get("port") {
            p if p.is_empty() => protocol.default_port(),
            p => match p.parse::<u16>() {
                Ok(v) if v > 0 => v,
                _ => {
                    warnings.push(format!("row {}: invalid port '{p}', skipped", i + 1));
                    continue;
                }
            },
        };
        let folder: Vec<String> =
            get("folder").split(['/', '\\']).map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()).collect();
        let s = Session {
            name: get("name"),
            host,
            port,
            protocol,
            username: get("username"),
            device_type: DeviceType::parse(&get("device_type")).unwrap_or_default(),
            description: get("description"),
            unit: get("unit"),
            floor: get("floor"),
            role: get("role"),
            tags: get("tags").split([';', '|']).map(|t| t.trim().to_owned()).filter(|t| !t.is_empty()).collect(),
            ..Default::default()
        };
        let mut s = finish_session(&mut ws, s, &folder);
        if let Some(os) = OsProfile::parse(&get("os_profile")).filter(|_| !get("os_profile").is_empty()) {
            s.os_profile = os;
        }
        if let Some(a) = parse_auth(&get("auth_method")) {
            s.auth_method = a;
        }
        if let Some(l) = parse_bool(&get("legacy_algorithms")) {
            s.legacy_algorithms = l;
        }
        let j = get("jump_host");
        if !j.is_empty() {
            jumps.push((s.id.clone(), j));
        }
        ws.sessions.push(s);
    }
    for (sid, jump) in jumps {
        let target = ws
            .sessions
            .iter()
            .find(|s| s.id != sid && (s.host.eq_ignore_ascii_case(&jump) || s.name.eq_ignore_ascii_case(&jump)))
            .map(|s| s.id.clone());
        match target {
            Some(t) => {
                if let Some(s) = ws.sessions.iter_mut().find(|s| s.id == sid) {
                    s.jump_host_id = Some(t);
                }
            }
            None => warnings.push(format!("jump host '{jump}' not found in file")),
        }
    }
    Ok(ImportBundle { source: source.into(), workspace: ws, warnings, ..Default::default() })
}

pub fn parse_csv(text: &str) -> Result<ImportBundle> {
    let mut rdr = csv::ReaderBuilder::new().flexible(true).trim(csv::Trim::All).from_reader(text.as_bytes());
    let headers: Vec<&'static str> = rdr.headers()?.iter().map(canonical).collect();
    if !headers.contains(&"host") {
        return Err(Error::Parse("CSV needs a 'host' (or 'ip'/'address') column".into()));
    }
    let mut rows = Vec::new();
    for rec in rdr.records() {
        let rec = rec?;
        let mut m = HashMap::new();
        for (h, v) in headers.iter().zip(rec.iter()) {
            if !h.is_empty() {
                m.insert(*h, v.to_owned());
            }
        }
        rows.push(m);
    }
    from_rows(rows, "CSV")
}

pub fn parse_json(text: &str) -> Result<ImportBundle> {
    let v: serde_json::Value = serde_json::from_str(text)?;
    // PulseTerm plain export or a bare workspace.
    let ws_value = if v.get("format").and_then(|f| f.as_str()) == Some(crate::backup::PLAIN_FORMAT) {
        v.get("workspace").cloned()
    } else if v.get("sessions").is_some() {
        Some(v.clone())
    } else {
        None
    };
    if let Some(wv) = ws_value {
        let ws: Workspace = serde_json::from_value(wv)?;
        return Ok(ImportBundle { source: "JSON".into(), workspace: ws, ..Default::default() });
    }
    let arr = v.as_array().ok_or_else(|| Error::Parse("expected a PulseTerm export or an array of hosts".into()))?;
    let rows = arr
        .iter()
        .filter_map(|o| o.as_object())
        .map(|o| {
            o.iter()
                .filter_map(|(k, val)| {
                    let c = canonical(k);
                    if c.is_empty() {
                        return None;
                    }
                    let s = match val {
                        serde_json::Value::String(s) => s.clone(),
                        serde_json::Value::Array(a) => {
                            a.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(";")
                        }
                        serde_json::Value::Null => String::new(),
                        other => other.to_string(),
                    };
                    Some((c, s))
                })
                .collect()
        })
        .collect();
    from_rows(rows, "JSON")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn csv_with_aliases() {
        let csv = "Name,IP,Port,Protocol,User,Group,Type,OS,Location,Floor,Tags,Legacy,Jump\n\
                   core1,10.0.0.1,,ssh,admin,DC/Core,core,cisco_nxos,Server Room,1,dc;nexus,yes,\n\
                   bastion,10.0.0.254,22,ssh,ops,DC,linux_server,,,,,no,\n\
                   sw-3,10.0.3.1,23,telnet,,Floors/3,access,,Office,3,,,bastion\n\
                   bad,,22,ssh,,,,,,,,,\n\
                   bad2,10.0.0.9,99999,ssh,,,,,,,,,\n";
        let b = parse_csv(csv).unwrap();
        let ws = &b.workspace;
        assert_eq!(ws.sessions.len(), 3);
        let c = &ws.sessions[0];
        assert_eq!(c.os_profile, OsProfile::CiscoNxos);
        assert_eq!(c.tags, vec!["dc", "nexus"]);
        assert_eq!(c.description, "Server Room");
        assert!(c.legacy_algorithms);
        assert_eq!(ws.folder_path(c.folder_id.as_deref()), vec!["DC", "Core"]);
        let sw = &ws.sessions[2];
        assert_eq!((sw.protocol, sw.port), (Protocol::Telnet, 23));
        assert_eq!(sw.jump_host_id.as_deref(), Some(ws.sessions[1].id.as_str()));
        assert_eq!(b.warnings.len(), 2, "{:?}", b.warnings);
    }

    #[test]
    fn csv_requires_host() {
        assert!(parse_csv("name,port\na,22\n").is_err());
    }

    #[test]
    fn json_array_and_export_roundtrip() {
        let j = r#"[{"name":"a","host":"1.1.1.1","tags":["x","y"],"port":2222},{"ip":"2.2.2.2","folder":"F"}]"#;
        let b = parse_json(j).unwrap();
        assert_eq!(b.workspace.sessions.len(), 2);
        assert_eq!(b.workspace.sessions[0].port, 2222);
        assert_eq!(b.workspace.sessions[0].tags, vec!["x", "y"]);

        let exported = crate::backup::export_plain_json(&b.workspace).unwrap();
        let back = parse_json(&exported).unwrap();
        assert_eq!(back.workspace.sessions, b.workspace.sessions);
        assert_eq!(back.workspace.folders, b.workspace.folders);
    }

    #[test]
    fn csv_export_reimport() {
        let b = parse_json(r#"[{"name":"a","host":"1.1.1.1","folder":"X/Y","tags":"t1;t2","role":"core"}]"#).unwrap();
        let csv = crate::backup::export_csv(&b.workspace).unwrap();
        let back = parse_csv(&csv).unwrap();
        let (s1, s2) = (&b.workspace.sessions[0], &back.workspace.sessions[0]);
        assert_eq!((s1.host.clone(), s1.tags.clone(), s1.role.clone()), (s2.host.clone(), s2.tags.clone(), s2.role.clone()));
        assert_eq!(back.workspace.folder_path(s2.folder_id.as_deref()), vec!["X", "Y"]);
    }
}
