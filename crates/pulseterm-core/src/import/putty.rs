//! PuTTY sessions importer (Windows registry export, `.reg`).
//!
//! Export on Windows with:
//! `reg export "HKCU\Software\SimonTatham\PuTTY\Sessions" putty.reg`
//! Session names are URL-encoded (`My%20Switch`); PuTTY's "folders" are commonly
//! emulated with `/` or `\` in names (e.g. by KiTTY / SuperPuTTY), which we honor.

use super::finish_session;
use crate::merge::{ImportBundle, KeyFileRef};
use crate::model::{AuthMethod, Protocol, Session, Workspace};
use crate::Result;

const PREFIX: &str = "\\software\\simontatham\\putty\\sessions\\";

fn url_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() && bytes[i + 1].is_ascii_hexdigit() && bytes[i + 2].is_ascii_hexdigit() {
            let hex = |b: u8| (b as char).to_digit(16).unwrap_or(0) as u8;
            out.push(hex(bytes[i + 1]) << 4 | hex(bytes[i + 2]));
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn reg_string(v: &str) -> Option<String> {
    let v = v.trim();
    let inner = v.strip_prefix('"')?.strip_suffix('"')?;
    Some(inner.replace("\\\\", "\\").replace("\\\"", "\""))
}

fn reg_dword(v: &str) -> Option<u32> {
    u32::from_str_radix(v.trim().strip_prefix("dword:")?, 16).ok()
}

#[derive(Default)]
struct Raw {
    name: String,
    host: String,
    port: Option<u32>,
    protocol: String,
    user: String,
    key_file: String,
    serial_line: String,
    serial_speed: Option<u32>,
}

pub fn parse(text: &str) -> Result<ImportBundle> {
    let mut raws: Vec<Raw> = Vec::new();
    let mut cur: Option<Raw> = None;
    for raw in text.lines() {
        let line = raw.trim();
        if line.starts_with('[') {
            if let Some(r) = cur.take() {
                raws.push(r);
            }
            let path = line.trim_start_matches('[').trim_end_matches(']');
            let lower = path.to_ascii_lowercase();
            if let Some(pos) = lower.find(PREFIX) {
                let name = &path[pos + PREFIX.len()..];
                if !name.is_empty() && !name.contains('\\') {
                    cur = Some(Raw { name: url_decode(name), ..Default::default() });
                }
            }
            continue;
        }
        let Some(r) = cur.as_mut() else { continue };
        let Some((k, v)) = line.split_once('=') else { continue };
        let key = reg_string(k).unwrap_or_default();
        match key.as_str() {
            "HostName" => r.host = reg_string(v).unwrap_or_default(),
            "PortNumber" => r.port = reg_dword(v),
            "Protocol" => r.protocol = reg_string(v).unwrap_or_default(),
            "UserName" => r.user = reg_string(v).unwrap_or_default(),
            "PublicKeyFile" => r.key_file = reg_string(v).unwrap_or_default(),
            "SerialLine" => r.serial_line = reg_string(v).unwrap_or_default(),
            "SerialSpeed" => r.serial_speed = reg_dword(v),
            _ => {}
        }
    }
    if let Some(r) = cur.take() {
        raws.push(r);
    }

    let mut ws = Workspace::default();
    let mut warnings = Vec::new();
    let mut key_files = Vec::new();
    for r in raws {
        if r.name == "Default Settings" {
            continue;
        }
        let Some(protocol) = Protocol::parse(&r.protocol) else {
            warnings.push(format!("'{}': protocol '{}' not supported, skipped", r.name, r.protocol));
            continue;
        };
        let mut r = r;
        if protocol == Protocol::Serial {
            if !r.serial_line.trim().is_empty() {
                r.host = r.serial_line.trim().to_owned();
            }
            r.port = Some(0);
        }
        if r.host.trim().is_empty() {
            warnings.push(format!("'{}': no host name, skipped", r.name));
            continue;
        }
        // Optional "user@host" in HostName.
        let (user, host) = match r.host.split_once('@') {
            Some((u, h)) if r.user.is_empty() => (u.to_owned(), h.to_owned()),
            _ => (r.user.clone(), r.host.clone()),
        };
        let mut parts: Vec<String> = r.name.split(['/', '\\']).map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()).collect();
        let name = parts.pop().unwrap_or_else(|| host.clone());
        let mut folder = vec!["PuTTY".to_string()];
        folder.extend(parts);
        let s = Session {
            name,
            host,
            port: r.port.and_then(|p| u16::try_from(p).ok()).unwrap_or(protocol.default_port()),
            protocol,
            username: user,
            ..Default::default()
        };
        let mut s = finish_session(&mut ws, s, &folder);
        if let Some(baud) = r.serial_speed.filter(|_| protocol == Protocol::Serial) {
            s.serial.baud_rate = baud;
        }
        if !r.key_file.is_empty() && protocol == Protocol::Ssh {
            s.auth_method = AuthMethod::PublicKey;
            key_files.push(KeyFileRef { session_id: s.id.clone(), path: r.key_file.clone() });
        }
        ws.sessions.push(s);
    }
    Ok(ImportBundle { source: "PuTTY".into(), workspace: ws, warnings, key_files, ..Default::default() })
}

#[cfg(test)]
mod tests {
    use super::*;

    const REG: &str = "Windows Registry Editor Version 5.00\r\n\r\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions]\r\n\r\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Default%20Settings]\r\n\"HostName\"=\"\"\r\n\r\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\Core%2FNexus%20Core%201]\r\n\"HostName\"=\"10.0.0.1\"\r\n\"PortNumber\"=dword:00000016\r\n\"Protocol\"=\"ssh\"\r\n\"UserName\"=\"admin\"\r\n\"PublicKeyFile\"=\"C:\\\\Users\\\\me\\\\key.ppk\"\r\n\r\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\old%20switch]\r\n\"HostName\"=\"ops@10.0.0.2\"\r\n\"PortNumber\"=dword:00000017\r\n\"Protocol\"=\"telnet\"\r\n\r\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\console]\r\n\"HostName\"=\"\"\r\n\"Protocol\"=\"serial\"\r\n\"SerialLine\"=\"COM3\"\r\n\"SerialSpeed\"=dword:0001c200\r\n\r\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\legacy]\r\n\"HostName\"=\"10.9.9.9\"\r\n\"Protocol\"=\"rlogin\"\r\n";

    #[test]
    fn parses_reg_export() {
        let b = parse(REG).unwrap();
        let ws = &b.workspace;
        assert_eq!(ws.sessions.len(), 3);
        let console = &ws.sessions[2];
        assert_eq!((console.protocol, console.host.as_str(), console.serial.baud_rate), (Protocol::Serial, "COM3", 115200));
        assert!(console.validate().is_ok());
        let core = &ws.sessions[0];
        assert_eq!(core.name, "Nexus Core 1");
        assert_eq!((core.host.as_str(), core.port, core.username.as_str()), ("10.0.0.1", 22, "admin"));
        assert_eq!(ws.folder_path(core.folder_id.as_deref()), vec!["PuTTY", "Core"]);
        assert_eq!(b.key_files[0].path, "C:\\Users\\me\\key.ppk");
        let sw = &ws.sessions[1];
        assert_eq!((sw.protocol, sw.port, sw.username.as_str(), sw.host.as_str()), (Protocol::Telnet, 23, "ops", "10.0.0.2"));
        assert_eq!(b.warnings.len(), 1);
    }

    #[test]
    fn utf16_reg_is_decoded() {
        let mut bytes = vec![0xFF, 0xFE];
        for u in REG.encode_utf16() {
            bytes.extend_from_slice(&u.to_le_bytes());
        }
        let text = crate::import::decode_text(&bytes);
        assert_eq!(parse(&text).unwrap().workspace.sessions.len(), 3);
        assert_eq!(crate::import::ImportKind::detect("x.reg", &bytes), Some(crate::import::ImportKind::Putty));
    }

    #[test]
    fn url_decoding() {
        assert_eq!(url_decode("a%20b%2Fc"), "a b/c");
        assert_eq!(url_decode("100%"), "100%");
        assert_eq!(url_decode("%zz"), "%zz");
    }
}
