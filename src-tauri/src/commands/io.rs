//! Export (encrypted backup / plain JSON / CSV) and two-phase import (preview → apply).

use crate::error::{CmdError, CmdResult};
use crate::state::AppState;
use pulseterm_core::backup::{self, BackupPayload};
use pulseterm_core::crypto::KdfParams;
use pulseterm_core::import::{self, ImportKind};
use pulseterm_core::merge::{merge, ImportBundle, ImportPreview, MergeMode};
use pulseterm_core::model::Credential;
use pulseterm_core::secret::Secret;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};
use zeroize::Zeroizing;

#[tauri::command]
pub async fn export_backup(
    app: AppHandle,
    path: String,
    password: String,
    include_secrets: bool,
    include_known_hosts: bool,
) -> CmdResult<()> {
    let password = Zeroizing::new(password);
    let payload = app.state::<AppState>().with_store(|s| {
        Ok(BackupPayload {
            app: "PulseTerm".into(),
            exported_at: pulseterm_core::now_unix(),
            workspace: s.workspace()?,
            credentials: s.credentials()?,
            known_hosts: if include_known_hosts { Some(s.known_hosts()?) } else { None },
        })
    })?;
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        backup::encrypt_backup(&payload, &password, include_secrets, KdfParams::recommended()?)
    })
    .await
    .map_err(|e| CmdError::new("internal", e.to_string()))??;
    pulseterm_core::vault::atomic_write(Path::new(&path), &bytes)?;
    Ok(())
}

#[tauri::command]
pub fn export_plain(state: State<'_, AppState>, path: String, format: String) -> CmdResult<()> {
    let ws = state.with_store(|s| s.workspace())?;
    let text = match format.as_str() {
        "csv" => backup::export_csv(&ws)?,
        "json" => backup::export_plain_json(&ws)?,
        other => return Err(CmdError::new("validation", format!("unknown format {other}"))),
    };
    std::fs::write(path, text)?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewResponse {
    pub token: String,
    pub kind: ImportKind,
    pub preview: ImportPreview,
}

#[tauri::command]
pub async fn import_preview(
    app: AppHandle,
    path: String,
    kind: Option<ImportKind>,
    password: Option<String>,
    mode: MergeMode,
) -> CmdResult<PreviewResponse> {
    let bytes = std::fs::read(&path)?;
    let file_name = Path::new(&path).file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default();
    let kind = kind
        .or_else(|| ImportKind::detect(&file_name, &bytes))
        .ok_or_else(|| CmdError::new("format", "could not detect the file format — choose it explicitly"))?;

    let mut bundle = if kind == ImportKind::PulsetermBackup {
        let pw = Zeroizing::new(password.ok_or_else(|| CmdError::new("password_required", "this backup is encrypted"))?);
        let payload = tauri::async_runtime::spawn_blocking(move || backup::decrypt_backup(&bytes, &pw))
            .await
            .map_err(|e| CmdError::new("internal", e.to_string()))??;
        ImportBundle {
            source: "PulseTerm backup".into(),
            workspace: payload.workspace,
            credentials: payload.credentials,
            known_hosts: payload.known_hosts,
            ..Default::default()
        }
    } else {
        import::parse(kind, &bytes)?
    };

    load_key_files(&app, &mut bundle);

    let st = app.state::<AppState>();
    let preview = st.with_store(|s| {
        Ok(merge(&s.workspace()?, &s.credentials()?, &s.known_hosts()?, &bundle, mode).preview)
    })?;
    let token = pulseterm_core::new_id();
    st.imports.lock().unwrap().insert(token.clone(), bundle);
    Ok(PreviewResponse { token, kind, preview })
}

fn expand_home(app: &AppHandle, p: &str) -> PathBuf {
    if let Some(rest) = p.strip_prefix("~/").or_else(|| p.strip_prefix("~\\")) {
        if let Ok(home) = app.path().home_dir() {
            return home.join(rest);
        }
    }
    PathBuf::from(p)
}

/// Turn `IdentityFile` / `PublicKeyFile` references into host-private credentials.
fn load_key_files(app: &AppHandle, bundle: &mut ImportBundle) {
    let refs = std::mem::take(&mut bundle.key_files);
    let mut by_path: std::collections::HashMap<String, String> = Default::default();
    for kf in refs {
        let path = expand_home(app, &kf.path);
        let cred_id = match by_path.get(&kf.path) {
            Some(id) => Some(id.clone()),
            None => match std::fs::read_to_string(&path) {
                Ok(text) if text.starts_with("PuTTY-User-Key-File") => {
                    bundle.warnings.push(format!("{}: PuTTY .ppk keys must be converted to OpenSSH format", kf.path));
                    None
                }
                Ok(text) => {
                    let user = bundle.workspace.sessions.iter().find(|s| s.id == kf.session_id).map(|s| s.username.clone()).unwrap_or_default();
                    let name = path.file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_else(|| kf.path.clone());
                    let c = Credential {
                        id: pulseterm_core::new_id(),
                        name: format!("Key: {name}"),
                        username: user,
                        private_key: Some(Secret::new(text)),
                        shared: true,
                        notes: format!("Imported from {}", kf.path),
                        ..Default::default()
                    };
                    let id = c.id.clone();
                    bundle.credentials.push(c);
                    by_path.insert(kf.path.clone(), id.clone());
                    Some(id)
                }
                Err(e) => {
                    bundle.warnings.push(format!("{}: {e}", kf.path));
                    None
                }
            },
        };
        if let Some(id) = cred_id {
            if let Some(s) = bundle.workspace.sessions.iter_mut().find(|s| s.id == kf.session_id) {
                s.credential_id = Some(id);
            }
        }
    }
}

#[tauri::command]
pub fn import_apply(app: AppHandle, token: String, mode: MergeMode) -> CmdResult<ImportPreview> {
    let st = app.state::<AppState>();
    let mut bundle = st
        .imports
        .lock()
        .unwrap()
        .remove(&token)
        .ok_or_else(|| CmdError::new("not_found", "import expired — preview it again"))?;
    load_key_files(&app, &mut bundle);
    st.with_store(|s| {
        let r = merge(&s.workspace()?, &s.credentials()?, &s.known_hosts()?, &bundle, mode);
        match mode {
            MergeMode::Replace => s.replace_credentials(&r.credentials)?,
            MergeMode::Merge => s.put_credentials(&r.credentials)?,
        }
        s.save_workspace(&r.workspace)?;
        s.save_known_hosts(&r.known_hosts)?;
        Ok(r.preview)
    })
}

#[tauri::command]
pub fn import_discard(state: State<'_, AppState>, token: String) {
    state.imports.lock().unwrap().remove(&token);
}

#[tauri::command]
pub fn default_ssh_config_path(app: AppHandle) -> Option<String> {
    let p = app.path().home_dir().ok()?.join(".ssh").join("config");
    p.is_file().then(|| p.to_string_lossy().into_owned())
}
