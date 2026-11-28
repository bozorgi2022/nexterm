//! Importers for third-party session formats. Each returns an [`ImportBundle`].

pub mod csvjson;
pub mod mobaxterm;
pub mod putty;
pub mod ssh_config;

use crate::merge::ImportBundle;
use crate::model::{AuthMethod, DeviceType, Protocol, Session, Workspace};
use crate::{Error, Result};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImportKind {
    PulsetermBackup,
    Mobaxterm,
    SshConfig,
    Putty,
    Csv,
    Json,
}

impl ImportKind {
    /// Guess the format from the file name and contents.
    pub fn detect(file_name: &str, bytes: &[u8]) -> Option<Self> {
        let lower = file_name.to_ascii_lowercase();
        if crate::backup::is_encrypted_backup(bytes) || lower.ends_with(".pulseterm") {
            return Some(ImportKind::PulsetermBackup);
        }
        if lower.ends_with(".mxtsessions") || lower.ends_with(".mobaconf") {
            return Some(ImportKind::Mobaxterm);
        }
        if lower.ends_with(".reg") {
            return Some(ImportKind::Putty);
        }
        if lower.ends_with(".csv") {
            return Some(ImportKind::Csv);
        }
        if lower.ends_with(".json") {
            return Some(ImportKind::Json);
        }
        let text = decode_text(bytes);
        if text.contains("[Bookmarks") {
            Some(ImportKind::Mobaxterm)
        } else if text.contains("SimonTatham\\PuTTY\\Sessions") {
            Some(ImportKind::Putty)
        } else if text.lines().any(|l| l.trim_start().to_ascii_lowercase().starts_with("host ")) {
            Some(ImportKind::SshConfig)
        } else {
            None
        }
    }
}

/// Parse a non-encrypted import file.
pub fn parse(kind: ImportKind, bytes: &[u8]) -> Result<ImportBundle> {
    let text = decode_text(bytes);
    match kind {
        ImportKind::Mobaxterm => mobaxterm::parse(&text),
        ImportKind::SshConfig => ssh_config::parse(&text),
        ImportKind::Putty => putty::parse(&text),
        ImportKind::Csv => csvjson::parse_csv(&text),
        ImportKind::Json => csvjson::parse_json(&text),
        ImportKind::PulsetermBackup => Err(Error::Validation("encrypted backups need a password".into())),
    }
}

/// Decode UTF-8 / UTF-16 (LE/BE with BOM, as produced by `regedit`) text.
pub fn decode_text(bytes: &[u8]) -> String {
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
        let u: Vec<u16> = bytes[2..].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        return String::from_utf16_lossy(&u);
    }
    if bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF {
        let u: Vec<u16> = bytes[2..].chunks_exact(2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect();
        return String::from_utf16_lossy(&u);
    }
    let b = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    match std::str::from_utf8(b) {
        Ok(s) => s.to_owned(),
        // MobaXterm often writes Windows-1252; map bytes 1:1 as a lossless fallback.
        Err(_) => b.iter().map(|&c| c as char).collect(),
    }
}

/// Fill in sensible defaults for an imported session.
pub(crate) fn finish_session(ws: &mut Workspace, mut s: Session, folder_path: &[String]) -> Session {
    if s.id.is_empty() {
        s.id = crate::new_id();
    }
    if s.name.trim().is_empty() {
        s.name = s.host.clone();
    }
    if s.port == 0 {
        s.port = s.protocol.default_port();
    }
    if s.device_type == DeviceType::Other {
        s.device_type = DeviceType::guess(&format!("{} {}", s.name, folder_path.join(" ")), s.protocol);
    }
    s.os_profile = s.device_type.default_os();
    s.legacy_algorithms = s.device_type.is_network();
    s.sftp_enabled = s.protocol == Protocol::Ssh && s.device_type == DeviceType::LinuxServer;
    if s.protocol != Protocol::Ssh {
        s.auth_method = AuthMethod::PtyInteractive;
    }
    s.folder_id = ws.ensure_folder_path(folder_path);
    s.order = ws.sessions.len() as i64;
    s
}
