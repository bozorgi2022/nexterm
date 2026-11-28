//! Bulk run, config backups / diff, serial port listing and plain file export.

use crate::automation::{self, BackupSummary, BulkEvent};
use crate::error::{CmdError, CmdResult};
use crate::serial_conn::{self, PortInfo};
use crate::state::AppState;
use pulseterm_core::configs::{self, ConfigMeta, ConfigVersion};
use pulseterm_core::diff::DiffLine;
use tauri::ipc::Channel;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn bulk_run(app: AppHandle, session_ids: Vec<String>, commands: Vec<String>, timeout_secs: Option<u64>, on_event: Channel<BulkEvent>) -> CmdResult<()> {
    let commands: Vec<String> = commands.into_iter().map(|c| c.trim().to_owned()).filter(|c| !c.is_empty()).collect();
    if commands.is_empty() {
        return Err(CmdError::new("validation", "enter at least one command"));
    }
    if session_ids.is_empty() {
        return Err(CmdError::new("validation", "select at least one device"));
    }
    let timeout_ms = timeout_secs.unwrap_or(60).clamp(5, 900) * 1000;
    automation::bulk_run(app, session_ids, commands, timeout_ms, on_event).await
}

/// Manual backup (user present: host-key / password prompts may appear).
#[tauri::command]
pub async fn config_backup_run(app: AppHandle, session_ids: Vec<String>, on_event: Channel<BulkEvent>) -> CmdResult<BackupSummary> {
    let ids = if session_ids.is_empty() {
        let ws = {
            let st: State<'_, AppState> = tauri::Manager::state(&app);
            st.with_store(|s| s.workspace())?
        };
        automation::backup_targets(&ws)
    } else {
        session_ids
    };
    Ok(automation::run_backups(app, ids, true, Some(on_event)).await)
}

#[tauri::command]
pub fn config_backup_list(state: State<'_, AppState>) -> CmdResult<Vec<ConfigMeta>> {
    state.with_store(|s| Ok(s.config_index()?.entries))
}

#[tauri::command]
pub fn config_backup_get(state: State<'_, AppState>, id: String) -> CmdResult<ConfigVersion> {
    state.with_store(|s| s.config_version(&id))?.ok_or_else(|| CmdError::new("not_found", "backup not found"))
}

#[tauri::command]
pub fn config_backup_diff(state: State<'_, AppState>, old_id: String, new_id: String) -> CmdResult<Vec<DiffLine>> {
    let (a, b) = state.with_store(|s| Ok((s.config_version(&old_id)?, s.config_version(&new_id)?)))?;
    match (a, b) {
        (Some(a), Some(b)) => Ok(configs::diff_versions(&a.text, &b.text)),
        _ => Err(CmdError::new("not_found", "backup not found")),
    }
}

#[tauri::command]
pub fn config_backup_delete(state: State<'_, AppState>, id: String) -> CmdResult<bool> {
    state.with_store(|s| s.delete_config(&id))
}

#[tauri::command]
pub fn serial_ports_list() -> Vec<PortInfo> {
    serial_conn::list_ports()
}

/// Write a user-chosen export (bulk results, a config version) to disk.
#[tauri::command]
pub fn save_text_file(path: String, content: String) -> CmdResult<()> {
    std::fs::write(path, content)?;
    Ok(())
}
