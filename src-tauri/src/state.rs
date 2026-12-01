use crate::connection::Connection;
use crate::error::{CmdError, CmdResult};
use pulseterm_core::merge::ImportBundle;
use pulseterm_core::store::Store;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tokio::sync::oneshot;

/// Non-sensitive preferences, stored in plain `settings.json`.
#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SyntaxColors {
    pub errors: Option<String>,
    pub down: Option<String>,
    pub notconnect: Option<String>,
    pub disabled: Option<String>,
    pub warnings: Option<String>,
    pub up: Option<String>,
    pub interfaces: Option<String>,
    pub ip_addresses: Option<String>,
    pub mac_addresses: Option<String>,
    pub keywords: Option<String>,
}

/// Non-sensitive preferences, stored in plain `settings.json`.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// 0 = never auto-lock.
    pub auto_lock_minutes: u32,
    pub keychain_enabled: bool,
    pub clipboard_clear_secs: u32,
    pub highlight_enabled: bool,
    pub syntax_colors: Option<SyntaxColors>,
    pub auto_close_on_exit: bool,
    pub font_size: u16,
    pub watermark_enabled: bool,
    pub transcript_dir: Option<String>,
    pub probe_interval_secs: u32,
    /// Dangerous-command guard: "multiexec" (default) | "always" | "off". Enforced in the UI.
    pub danger_guard: String,
    /// Automatic config backup interval; 0 = off.
    pub backup_interval_hours: u32,
    /// Versions kept per device.
    pub backup_keep: u32,
    /// UI language: "fa" | "en".
    pub language: String,
    /// Active UI architecture/layout template: "nexterm" | "mobaxterm" | "termius" | "securecrt" | "bento-arc" | "noc-deck".
    pub ui_layout: String,
    /// Active UI theme.
    pub theme: String,
    pub two_factor_enabled: bool,
    pub two_factor_secret: Option<String>,
    pub font_fa: Option<String>,
    pub font_size_fa: Option<u16>,
    pub font_en: Option<String>,
    pub font_size_en: Option<u16>,
    pub terminal_font: Option<String>,
    pub auto_update_enabled: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            auto_lock_minutes: 15,
            keychain_enabled: false,
            clipboard_clear_secs: 20,
            highlight_enabled: true,
            syntax_colors: None,
            auto_close_on_exit: true,
            font_size: 14,
            watermark_enabled: true,
            transcript_dir: None,
            probe_interval_secs: 60,
            danger_guard: "multiexec".into(),
            backup_interval_hours: 0,
            backup_keep: 30,
            language: "fa".into(),
            ui_layout: "nexterm".into(),
            theme: "navy".into(),
            two_factor_enabled: false,
            two_factor_secret: None,
            font_fa: Some("Vazirmatn".into()),
            font_size_fa: Some(13),
            font_en: Some("Inter".into()),
            font_size_en: Some(13),
            terminal_font: Some("JetBrains Mono".into()),
            auto_update_enabled: true,
        }
    }
}

/// Answer to a host-key / auth prompt shown in the UI.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PromptAnswer {
    pub accept: bool,
    pub values: Vec<String>,
}

pub struct Paths {
    pub data_dir: PathBuf,
    pub vault: PathBuf,
    pub settings: PathBuf,
}

pub struct AppState {
    pub paths: Paths,
    pub store: Mutex<Option<Store>>,
    pub settings: Mutex<Settings>,
    pub conns: Mutex<HashMap<String, Arc<Connection>>>,
    pub prompts: Mutex<HashMap<String, oneshot::Sender<PromptAnswer>>>,
    pub imports: Mutex<HashMap<String, ImportBundle>>,
    pub last_activity: Mutex<Instant>,
    /// Unix time of the last scheduled backup run.
    pub last_auto_backup: Mutex<u64>,
}

impl AppState {
    pub fn new(data_dir: PathBuf) -> Self {
        let settings_path = data_dir.join("settings.json");
        let settings = std::fs::read(&settings_path)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        AppState {
            paths: Paths { vault: data_dir.join("vault.json"), settings: settings_path, data_dir },
            store: Mutex::new(None),
            settings: Mutex::new(settings),
            conns: Mutex::new(HashMap::new()),
            prompts: Mutex::new(HashMap::new()),
            imports: Mutex::new(HashMap::new()),
            last_activity: Mutex::new(Instant::now()),
            last_auto_backup: Mutex::new(0),
        }
    }

    pub fn settings(&self) -> Settings {
        self.settings.lock().unwrap().clone()
    }

    pub fn save_settings(&self, s: Settings) -> CmdResult<()> {
        let bytes = serde_json::to_vec_pretty(&s).map_err(|e| CmdError::new("io", e.to_string()))?;
        pulseterm_core::vault::atomic_write(&self.paths.settings, &bytes)?;
        *self.settings.lock().unwrap() = s;
        Ok(())
    }

    /// Run `f` against the unlocked store.
    pub fn with_store<T>(&self, f: impl FnOnce(&mut Store) -> pulseterm_core::Result<T>) -> CmdResult<T> {
        let mut guard = self.store.lock().unwrap();
        match guard.as_mut() {
            Some(s) if s.vault.is_unlocked() => Ok(f(s)?),
            _ => Err(CmdError::new("locked", "vault is locked")),
        }
    }

    pub fn touch(&self) {
        *self.last_activity.lock().unwrap() = Instant::now();
    }

    pub fn connection(&self, id: &str) -> CmdResult<Arc<Connection>> {
        self.conns
            .lock()
            .unwrap()
            .get(id)
            .cloned()
            .ok_or_else(|| CmdError::new("not_found", "connection not found"))
    }
}
