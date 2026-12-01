//! PulseTerm Tauri application: wires the core library to SSH/Telnet/SFTP I/O,
//! the OS keychain and the React frontend.

mod automation;
mod commands;
mod connection;
mod error;
mod keychain;
mod probe;
mod prompt;
mod serial_conn;
mod ssh;
mod state;
mod telnet_conn;

use state::AppState;
use std::time::Duration;
use tauri::{Emitter, Manager};

/// Lock the vault after the configured idle time.
fn spawn_auto_lock(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(10));
        loop {
            tick.tick().await;
            let st = app.state::<AppState>();
            let minutes = st.settings().auto_lock_minutes;
            if minutes == 0 {
                continue;
            }
            let idle = st.last_activity.lock().unwrap().elapsed();
            if idle < Duration::from_secs(minutes as u64 * 60) {
                continue;
            }
            let locked_now = {
                let mut guard = st.store.lock().unwrap();
                guard.take().is_some()
            };
            if locked_now {
                let _ = app.emit("vault-locked", ());
            }
        }
    });
}

/// Unattended config backups every `backup_interval_hours` while the vault is unlocked.
/// Runs non-interactively: hosts with an untrusted key or no stored password fail
/// instead of prompting.
fn spawn_backup_scheduler(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(60));
        loop {
            tick.tick().await;
            let st = app.state::<AppState>();
            let hours = st.settings().backup_interval_hours;
            if hours == 0 {
                continue;
            }
            let Ok((ws, latest)) = st.with_store(|s| {
                let latest = s.config_index()?.entries.iter().map(|e| e.taken_at).max().unwrap_or(0);
                Ok((s.workspace()?, latest))
            }) else {
                continue; // locked
            };
            let now = pulseterm_core::now_unix();
            let last = (*st.last_auto_backup.lock().unwrap()).max(latest);
            if now.saturating_sub(last) < hours as u64 * 3600 {
                continue;
            }
            *st.last_auto_backup.lock().unwrap() = now;
            let ids = automation::backup_targets(&ws);
            if ids.is_empty() {
                continue;
            }
            let summary = automation::run_backups(app.clone(), ids, false, None).await;
            let _ = app.emit("config-backup-finished", summary);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(AppState::new(dir));
            spawn_auto_lock(app.handle().clone());
            spawn_backup_scheduler(app.handle().clone());
            if let Some(w) = app.get_webview_window("main") {
                if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")) {
                    let _ = w.set_icon(icon);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::vault::vault_status,
            commands::vault::vault_create,
            commands::vault::vault_unlock,
            commands::vault::vault_unlock_keychain,
            commands::vault::vault_lock,
            commands::vault::vault_change_password,
            commands::vault::settings_get,
            commands::vault::settings_set,
            commands::vault::touch_activity,
            commands::vault::workspace_get,
            commands::vault::workspace_save,
            commands::vault::credentials_list,
            commands::vault::credential_save,
            commands::vault::credential_delete,
            commands::vault::credential_copy_secret,
            commands::vault::known_hosts_list,
            commands::vault::known_hosts_remove,
            commands::io::export_backup,
            commands::io::export_plain,
            commands::io::import_preview,
            commands::io::import_apply,
            commands::io::import_discard,
            commands::io::default_ssh_config_path,
            commands::terminal::terminal_open,
            commands::terminal::terminal_attach,
            commands::terminal::terminal_write,
            commands::terminal::terminal_broadcast,
            commands::terminal::terminal_resize,
            commands::terminal::terminal_close,
            commands::terminal::prompt_respond,
            commands::terminal::transcript_start,
            commands::terminal::transcript_stop,
            commands::terminal::probe_hosts,
            commands::terminal::ping_host,
            commands::terminal::detach_window,
            commands::terminal::close_window,
            commands::terminal::window_minimize,
            commands::terminal::window_toggle_maximize,
            commands::terminal::window_is_maximized,
            commands::terminal::check_tabbar_dock,
            commands::sftp::sftp_list,
            commands::sftp::sftp_download,
            commands::sftp::sftp_upload,
            commands::sftp::sftp_mkdir,
            commands::sftp::sftp_remove,
            commands::sftp::sftp_rename,
            commands::automation::bulk_run,
            commands::automation::config_backup_run,
            commands::automation::config_backup_list,
            commands::automation::config_backup_get,
            commands::automation::config_backup_diff,
            commands::automation::config_backup_delete,
            commands::automation::serial_ports_list,
            commands::automation::save_text_file,
            commands::updater::update_check,
            commands::updater::update_install,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PulseTerm");
}
