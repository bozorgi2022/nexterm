//! Export formats: encrypted `.pulseterm` backup, plain JSON and CSV.

use crate::crypto::{self, KdfParams, SealedBox};
use crate::known_hosts::KnownHosts;
use crate::model::{Credential, Workspace};
use crate::{Error, Result};
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

pub const BACKUP_FORMAT: &str = "pulseterm-backup";
pub const BACKUP_VERSION: u32 = 1;
pub const PLAIN_FORMAT: &str = "pulseterm-plain";
pub const MIN_BACKUP_PASSWORD: usize = 8;

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BackupPayload {
    pub app: String,
    pub exported_at: u64,
    pub workspace: Workspace,
    pub credentials: Vec<Credential>,
    pub known_hosts: Option<KnownHosts>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupEnvelope {
    pub format: String,
    pub version: u32,
    pub include_secrets: bool,
    pub kdf: KdfParams,
    pub sealed: SealedBox,
}

fn header_aad(version: u32, include_secrets: bool, kdf: &KdfParams) -> Result<Vec<u8>> {
    let kdf_json = serde_json::to_string(kdf)?;
    Ok(format!("{BACKUP_FORMAT}|v{version}|secrets={include_secrets}|{kdf_json}").into_bytes())
}

/// Remove every secret field from credentials (keeps profile names/usernames).
pub fn strip_secrets(creds: &[Credential]) -> Vec<Credential> {
    creds
        .iter()
        .map(|c| Credential { password: None, private_key: None, passphrase: None, enable_password: None, ..c.clone() })
        .collect()
}

pub fn encrypt_backup(payload: &BackupPayload, password: &str, include_secrets: bool, kdf: KdfParams) -> Result<Vec<u8>> {
    if password.chars().count() < MIN_BACKUP_PASSWORD {
        return Err(Error::Validation(format!("backup password must be at least {MIN_BACKUP_PASSWORD} characters")));
    }
    let mut payload = payload.clone();
    payload.app = "PulseTerm".into();
    if !include_secrets {
        payload.credentials = strip_secrets(&payload.credentials);
    }
    let key = kdf.derive(password.as_bytes())?;
    let plaintext = Zeroizing::new(serde_json::to_vec(&payload)?);
    let aad = header_aad(BACKUP_VERSION, include_secrets, &kdf)?;
    let sealed = crypto::seal(&key, &plaintext, &aad)?;
    let env = BackupEnvelope { format: BACKUP_FORMAT.into(), version: BACKUP_VERSION, include_secrets, kdf, sealed };
    Ok(serde_json::to_vec_pretty(&env)?)
}

pub fn is_encrypted_backup(bytes: &[u8]) -> bool {
    serde_json::from_slice::<serde_json::Value>(bytes)
        .ok()
        .and_then(|v| v.get("format").and_then(|f| f.as_str()).map(|f| f == BACKUP_FORMAT))
        .unwrap_or(false)
}

pub fn decrypt_backup(bytes: &[u8], password: &str) -> Result<BackupPayload> {
    let env: BackupEnvelope =
        serde_json::from_slice(bytes).map_err(|e| Error::Format(format!("not a PulseTerm backup: {e}")))?;
    if env.format != BACKUP_FORMAT {
        return Err(Error::Format(format!("unexpected format '{}'", env.format)));
    }
    if env.version != BACKUP_VERSION {
        return Err(Error::Format(format!("unsupported backup version {}", env.version)));
    }
    env.kdf.validate()?;
    let key = env.kdf.derive(password.as_bytes())?;
    let aad = header_aad(env.version, env.include_secrets, &env.kdf)?;
    let pt = crypto::open(&key, &env.sealed, &aad)?;
    let mut payload: BackupPayload = serde_json::from_slice(&pt)?;
    if !env.include_secrets {
        payload.credentials = strip_secrets(&payload.credentials);
    }
    Ok(payload)
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlainExport {
    pub format: String,
    pub version: u32,
    pub workspace: Workspace,
}

/// Structure-only JSON (no secrets, no credential references).
pub fn export_plain_json(ws: &Workspace) -> Result<String> {
    let mut ws = ws.clone();
    for s in ws.sessions.iter_mut() {
        s.credential_id = None;
    }
    Ok(serde_json::to_string_pretty(&PlainExport { format: PLAIN_FORMAT.into(), version: 1, workspace: ws })?)
}

pub const CSV_HEADER: [&str; 16] = [
    "name", "host", "port", "protocol", "username", "folder", "device_type", "os_profile", "description",
    "unit", "floor", "role", "tags", "auth_method", "legacy_algorithms", "jump_host",
];

fn enum_str<T: Serialize>(v: &T) -> String {
    serde_json::to_value(v).ok().and_then(|v| v.as_str().map(str::to_owned)).unwrap_or_default()
}

/// One row per session; folder is a `/`-separated path.
pub fn export_csv(ws: &Workspace) -> Result<String> {
    let mut w = csv::Writer::from_writer(Vec::new());
    w.write_record(CSV_HEADER)?;
    for s in &ws.sessions {
        let jump = s
            .jump_host_id
            .as_ref()
            .and_then(|j| ws.sessions.iter().find(|x| &x.id == j))
            .map(|j| j.host.clone())
            .unwrap_or_default();
        w.write_record([
            s.name.clone(),
            s.host.clone(),
            s.port.to_string(),
            enum_str(&s.protocol),
            s.username.clone(),
            ws.folder_path(s.folder_id.as_deref()).join("/"),
            enum_str(&s.device_type),
            enum_str(&s.os_profile),
            s.description.clone(),
            s.unit.clone(),
            s.floor.clone(),
            s.role.clone(),
            s.tags.join(";"),
            enum_str(&s.auth_method),
            s.legacy_algorithms.to_string(),
            jump,
        ])?;
    }
    let bytes = w.into_inner().map_err(|e| Error::Parse(e.to_string()))?;
    String::from_utf8(bytes).map_err(|e| Error::Parse(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Folder, Session};

    fn sample() -> BackupPayload {
        let mut ws = Workspace::default();
        ws.folders.push(Folder { id: "f1".into(), name: "Core".into(), parent_id: None, order: 0, ..Default::default() });
        ws.sessions.push(Session {
            id: "s1".into(),
            name: "core1".into(),
            host: "10.0.0.1".into(),
            folder_id: Some("f1".into()),
            credential_id: Some("c1".into()),
            tags: vec!["dc".into(), "a,b".into()],
            ..Default::default()
        });
        BackupPayload {
            workspace: ws,
            credentials: vec![Credential {
                id: "c1".into(),
                name: "Net".into(),
                username: "admin".into(),
                password: Some("Pa55w0rd!".into()),
                shared: true,
                ..Default::default()
            }],
            ..Default::default()
        }
    }

    #[test]
    fn roundtrip_with_secrets() {
        let bytes = encrypt_backup(&sample(), "backup-pass", true, KdfParams::fast_for_tests()).unwrap();
        let text = String::from_utf8_lossy(&bytes);
        assert!(!text.contains("Pa55w0rd!") && !text.contains("10.0.0.1"));
        assert!(is_encrypted_backup(&bytes));
        let p = decrypt_backup(&bytes, "backup-pass").unwrap();
        assert_eq!(p.workspace, sample().workspace);
        assert_eq!(p.credentials[0].password.as_ref().unwrap().expose(), "Pa55w0rd!");
        assert_eq!(p.app, "PulseTerm");
    }

    #[test]
    fn roundtrip_without_secrets() {
        let bytes = encrypt_backup(&sample(), "backup-pass", false, KdfParams::fast_for_tests()).unwrap();
        let p = decrypt_backup(&bytes, "backup-pass").unwrap();
        assert!(p.credentials[0].password.is_none());
        assert_eq!(p.credentials[0].username, "admin");
    }

    #[test]
    fn wrong_password_and_tampering() {
        let bytes = encrypt_backup(&sample(), "backup-pass", true, KdfParams::fast_for_tests()).unwrap();
        assert!(matches!(decrypt_backup(&bytes, "nope-nope"), Err(Error::InvalidPassword)));

        // Flip the include_secrets flag in the header: AAD mismatch must be detected.
        let mut env: BackupEnvelope = serde_json::from_slice(&bytes).unwrap();
        env.include_secrets = false;
        let forged = serde_json::to_vec(&env).unwrap();
        assert!(decrypt_backup(&forged, "backup-pass").is_err());

        // Lower the KDF cost in the header.
        let mut env: BackupEnvelope = serde_json::from_slice(&bytes).unwrap();
        env.kdf.t_cost += 1;
        assert!(decrypt_backup(&serde_json::to_vec(&env).unwrap(), "backup-pass").is_err());

        assert!(decrypt_backup(b"{\"format\":\"other\"}", "backup-pass").is_err());
        assert!(decrypt_backup(b"garbage", "backup-pass").is_err());
    }

    #[test]
    fn short_password_rejected() {
        assert!(encrypt_backup(&sample(), "short", true, KdfParams::fast_for_tests()).is_err());
    }

    #[test]
    fn plain_exports_have_no_secrets() {
        let ws = sample().workspace;
        let json = export_plain_json(&ws).unwrap();
        assert!(json.contains("10.0.0.1"));
        assert!(!json.contains("c1\""));
        let csv = export_csv(&ws).unwrap();
        let mut lines = csv.lines();
        assert_eq!(lines.next().unwrap(), CSV_HEADER.join(","));
        let row = lines.next().unwrap();
        assert!(row.starts_with("core1,10.0.0.1,22,ssh,,Core,other,generic"));
        assert!(row.contains("\"dc;a,b\""), "quoted tags: {row}");
    }
}
