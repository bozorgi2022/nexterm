//! MobaXterm `.mxtsessions` (INI) importer.
//!
//! ```text
//! [Bookmarks_1]
//! SubRep=Datacenter\Core
//! ImgNum=41
//! core-sw-01= #109#0%10.0.0.1%22%admin%%-1%-1%...#MobaFont%10%...#0# #-1
//! ```
//! Session type ids: 109 = SSH, 98 = Telnet, 140 = SFTP. Others (RDP, VNC, serial…) are skipped.

use super::finish_session;
use crate::merge::ImportBundle;
use crate::model::{Protocol, Session, Workspace};
use crate::Result;

pub fn parse(text: &str) -> Result<ImportBundle> {
    let mut ws = Workspace::default();
    let mut warnings = Vec::new();
    let mut in_bookmarks = false;
    let mut folder: Vec<String> = Vec::new();

    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with(';') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            let section = &line[1..line.len() - 1];
            in_bookmarks = section.eq_ignore_ascii_case("Bookmarks") || section.to_ascii_lowercase().starts_with("bookmarks_");
            folder.clear();
            continue;
        }
        if !in_bookmarks {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else { continue };
        let key = key.trim();
        let value = value.trim();
        if key.eq_ignore_ascii_case("SubRep") {
            folder = value.split('\\').map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()).collect();
            continue;
        }
        if key.eq_ignore_ascii_case("ImgNum") || !value.starts_with('#') {
            continue;
        }
        let parts: Vec<&str> = value.split('#').collect();
        if parts.len() < 3 {
            warnings.push(format!("'{key}': unrecognized entry"));
            continue;
        }
        let (protocol, sftp) = match parts[1].trim() {
            "109" => (Protocol::Ssh, false),
            "140" => (Protocol::Ssh, true),
            "98" => (Protocol::Telnet, false),
            other => {
                warnings.push(format!("'{key}': session type #{other} is not SSH/Telnet/SFTP, skipped"));
                continue;
            }
        };
        let fields: Vec<&str> = parts[2].split('%').collect();
        let host = fields.get(1).map(|s| s.trim()).unwrap_or("");
        if host.is_empty() {
            warnings.push(format!("'{key}': missing host, skipped"));
            continue;
        }
        let port = fields.get(2).and_then(|p| p.trim().parse::<u16>().ok()).unwrap_or(protocol.default_port());
        let username = fields.get(3).map(|s| s.trim()).unwrap_or("").to_owned();
        let s = Session { name: key.to_owned(), host: host.to_owned(), port, protocol, username, ..Default::default() };
        let mut s = finish_session(&mut ws, s, &folder);
        if sftp {
            s.sftp_enabled = true;
        }
        ws.sessions.push(s);
    }

    Ok(ImportBundle { source: "MobaXterm".into(), workspace: ws, warnings, ..Default::default() })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{AuthMethod, DeviceType};

    const SAMPLE: &str = "[Bookmarks]\r\nSubRep=\r\nImgNum=42\r\nweb01= #109#0%192.168.10.5%22%root%%-1%-1%%%%%0%0%0%%%-1%0%0%0%%1080%%0%0%1#MobaFont%10%0%0%-1%15%236,236,236%30,30,30%180,180,192%0%-1%0%%xterm%-1%-1%_Std_Colors_0_%80%24%0%1%-1%<none>%%0%1%-1#0# #-1\r\n\r\n[Bookmarks_1]\r\nSubRep=Datacenter\\Core\r\nImgNum=41\r\nCORE-SW-01=#109#0%10.0.0.1%2222%admin%%-1%-1%%%%%0%0%0%%%-1%0%0%0%%1080%%0%0%1#MobaFont%10#0# #-1\r\nold-switch=#98#1%10.0.0.50%23%%%2%%%%%0%0%%1080%#MobaFont%10#0# #-1\r\nrdp-box=#91#4%10.0.0.99%3389%%-1%0%0%0%-1%0%0%-1%#MobaFont#0# #-1\r\n[Misc]\r\nfoo=#109#0%should.not.import%22%%\r\n";

    #[test]
    fn parses_sessions_and_folders() {
        let b = parse(SAMPLE).unwrap();
        let ws = &b.workspace;
        assert_eq!(ws.sessions.len(), 3, "{:?}", ws.sessions);
        let web = &ws.sessions[0];
        assert_eq!((web.host.as_str(), web.port, web.username.as_str()), ("192.168.10.5", 22, "root"));
        assert_eq!(web.folder_id, None);
        assert_eq!(web.device_type, DeviceType::LinuxServer);
        assert!(web.sftp_enabled);

        let core = &ws.sessions[1];
        assert_eq!(core.port, 2222);
        assert_eq!(ws.folder_path(core.folder_id.as_deref()), vec!["Datacenter", "Core"]);
        assert_eq!(core.device_type, DeviceType::Core);
        assert!(core.legacy_algorithms);

        let tel = &ws.sessions[2];
        assert_eq!(tel.protocol, Protocol::Telnet);
        assert_eq!(tel.port, 23);
        assert_eq!(tel.auth_method, AuthMethod::PtyInteractive);

        assert_eq!(b.warnings.len(), 1, "{:?}", b.warnings);
        assert!(b.warnings[0].contains("#91"));
    }
}
