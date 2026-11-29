//! Vault lifecycle, settings, credentials and known hosts.

use crate::error::{CmdError, CmdResult};
use crate::keychain;
use crate::state::{AppState, Settings};
use pulseterm_core::crypto::KdfParams;
use pulseterm_core::known_hosts::KnownHost;
use pulseterm_core::model::{Credential, CredentialMeta, Workspace};
use pulseterm_core::secret::Secret;
use pulseterm_core::store::Store;
use pulseterm_core::vault::Vault;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use zeroize::Zeroizing;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatus {
    pub exists: bool,
    pub unlocked: bool,
    pub keychain_enabled: bool,
}

#[tauri::command]
pub fn vault_status(state: State<'_, AppState>) -> VaultStatus {
    let unlocked = state.store.lock().unwrap().as_ref().is_some_and(|s| s.vault.is_unlocked());
    VaultStatus { exists: Vault::exists(&state.paths.vault), unlocked, keychain_enabled: state.settings().keychain_enabled }
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> CmdResult<T> + Send + 'static) -> CmdResult<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| CmdError::new("internal", e.to_string()))?
}

fn install_store(app: &AppHandle, store: Store) {
    let st = app.state::<AppState>();
    if st.settings().keychain_enabled {
        if let Ok(dek) = store.vault.export_dek() {
            let _ = keychain::store_dek(&dek);
        }
    }
    *st.store.lock().unwrap() = Some(store);
    st.touch();
}

#[tauri::command]
pub async fn vault_create(app: AppHandle, master: String) -> CmdResult<()> {
    let master = Zeroizing::new(master);
    let path = app.state::<AppState>().paths.vault.clone();
    let store = blocking(move || {
        let v = Vault::create(&path, &master, KdfParams::recommended()?)?;
        let mut s = Store::new(v);
        s.save_workspace(&default_workspace())?;
        Ok(s)
    })
    .await?;
    install_store(&app, store);
    Ok(())
}

#[tauri::command]
pub async fn vault_unlock(app: AppHandle, master: String) -> CmdResult<()> {
    let master = Zeroizing::new(master);
    let path = app.state::<AppState>().paths.vault.clone();
    let store = blocking(move || {
        let mut v = Vault::load(&path)?;
        v.unlock(&master)?;
        Ok(Store::new(v))
    })
    .await?;
    install_store(&app, store);
    Ok(())
}

#[tauri::command]
pub async fn vault_unlock_keychain(app: AppHandle) -> CmdResult<()> {
    let st = app.state::<AppState>();
    if !st.settings().keychain_enabled {
        return Err(CmdError::new("keychain", "keychain unlock is disabled"));
    }
    let dek = keychain::load_dek()?.ok_or_else(|| CmdError::new("keychain", "no key stored in the OS keychain"))?;
    let mut v = Vault::load(&st.paths.vault)?;
    v.unlock_with_dek(&dek)?;
    *st.store.lock().unwrap() = Some(Store::new(v));
    st.touch();
    Ok(())
}

#[tauri::command]
pub fn vault_lock(app: AppHandle) {
    let st = app.state::<AppState>();
    *st.store.lock().unwrap() = None; // drops the vault → DEK zeroized
    let _ = app.emit("vault-locked", ());
}

#[tauri::command]
pub async fn vault_change_password(app: AppHandle, old: String, new: String) -> CmdResult<()> {
    let (old, new) = (Zeroizing::new(old), Zeroizing::new(new));
    let path = app.state::<AppState>().paths.vault.clone();
    // Re-wrap on a fresh copy, then swap it in.
    let store = blocking(move || {
        let mut v = Vault::load(&path)?;
        v.change_password(&old, &new, KdfParams::recommended()?)?;
        Ok(Store::new(v))
    })
    .await?;
    install_store(&app, store);
    Ok(())
}

#[tauri::command]
pub fn settings_get(state: State<'_, AppState>) -> Settings {
    state.settings()
}

#[tauri::command]
pub fn settings_set(state: State<'_, AppState>, settings: Settings) -> CmdResult<()> {
    let before = state.settings();
    if settings.keychain_enabled && !before.keychain_enabled {
        let dek = state.with_store(|s| s.vault.export_dek())?;
        keychain::store_dek(&dek)?;
    } else if !settings.keychain_enabled && before.keychain_enabled {
        keychain::delete_dek()?;
    }
    state.save_settings(settings)
}

#[tauri::command]
pub fn touch_activity(state: State<'_, AppState>) {
    state.touch();
}

#[tauri::command]
pub fn workspace_get(state: State<'_, AppState>) -> CmdResult<Workspace> {
    state.with_store(|s| s.workspace())
}

#[tauri::command]
pub fn workspace_save(state: State<'_, AppState>, workspace: Workspace) -> CmdResult<()> {
    state.with_store(|s| s.save_workspace(&workspace))
}

#[tauri::command]
pub fn credentials_list(state: State<'_, AppState>) -> CmdResult<Vec<CredentialMeta>> {
    state.with_store(|s| s.credential_metas())
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CredentialInput {
    pub id: String,
    pub name: String,
    pub username: String,
    pub password: Option<String>,
    pub private_key: Option<String>,
    /// Read the key from disk in Rust so it never passes through the WebView.
    pub private_key_path: Option<String>,
    pub passphrase: Option<String>,
    pub enable_password: Option<String>,
    pub shared: bool,
    pub notes: String,
    /// Secret fields to erase: password | privateKey | passphrase | enablePassword.
    pub clear: Vec<String>,
}

fn apply_secret(slot: &mut Option<Secret>, new: Option<String>, clear: bool) {
    if clear {
        *slot = None;
    }
    if let Some(v) = new.filter(|v| !v.is_empty()) {
        *slot = Some(Secret::new(v));
    }
}

#[tauri::command]
pub fn credential_save(state: State<'_, AppState>, input: CredentialInput) -> CmdResult<CredentialMeta> {
    let mut private_key = input.private_key.clone();
    if let Some(p) = input.private_key_path.as_ref().filter(|p| !p.is_empty()) {
        let text = std::fs::read_to_string(p)?;
        if text.starts_with("PuTTY-User-Key-File") {
            return Err(CmdError::new("validation", "PuTTY .ppk keys are not supported — export as OpenSSH with PuTTYgen"));
        }
        private_key = Some(text);
    }
    state.with_store(|s| {
        let mut c: Credential = if input.id.is_empty() { Credential::default() } else { s.credential(&input.id)?.unwrap_or_default() };
        c.id = input.id.clone();
        c.name = input.name.clone();
        c.username = input.username.clone();
        c.shared = input.shared;
        c.notes = input.notes.clone();
        let has = |f: &str| input.clear.iter().any(|x| x == f);
        apply_secret(&mut c.password, input.password.clone(), has("password"));
        apply_secret(&mut c.private_key, private_key.clone(), has("privateKey"));
        apply_secret(&mut c.passphrase, input.passphrase.clone(), has("passphrase"));
        apply_secret(&mut c.enable_password, input.enable_password.clone(), has("enablePassword"));
        s.upsert_credential(c, true)
    })
}

#[tauri::command]
pub fn credential_delete(state: State<'_, AppState>, id: String) -> CmdResult<bool> {
    state.with_store(|s| s.delete_credential(&id))
}

/// Copy a secret to the clipboard from Rust (it never reaches JS) and clear it
/// after the configured delay if the clipboard still holds it.
#[tauri::command]
pub fn credential_copy_secret(app: AppHandle, id: String, field: String) -> CmdResult<()> {
    let st = app.state::<AppState>();
    let secret = st.with_store(|s| {
        let c = s.credential(&id)?.ok_or(pulseterm_core::Error::NotFound)?;
        let v = match field.as_str() {
            "password" => c.password,
            "passphrase" => c.passphrase,
            "enablePassword" => c.enable_password,
            "username" => Some(Secret::new(c.username)),
            _ => None,
        };
        Ok(v)
    })?;
    let secret = Zeroizing::new(secret.ok_or_else(|| CmdError::new("not_found", "field is empty"))?.expose().to_owned());
    app.clipboard().write_text(secret.to_string()).map_err(|e| CmdError::new("clipboard", e.to_string()))?;
    let secs = st.settings().clipboard_clear_secs.max(5);
    let app2 = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(secs as u64)).await;
        let current = app2.clipboard().read_text().map(Zeroizing::new);
        if matches!(&current, Ok(c) if c.as_str() == secret.as_str()) {
            let _ = app2.clipboard().write_text(String::new());
        }
    });
    Ok(())
}

#[tauri::command]
pub fn known_hosts_list(state: State<'_, AppState>) -> CmdResult<Vec<KnownHost>> {
    state.with_store(|s| Ok(s.known_hosts()?.entries))
}

#[tauri::command]
pub fn known_hosts_remove(state: State<'_, AppState>, host: String, port: u16) -> CmdResult<bool> {
    state.with_store(|s| {
        let mut kh = s.known_hosts()?;
        let removed = kh.remove(&host, port);
        s.save_known_hosts(&kh)?;
        Ok(removed)
    })
}

/// Default quick-command macros per OS profile for a brand-new vault.
pub fn default_workspace() -> Workspace {
    use pulseterm_core::model::{Macro, OsProfile::*};
    let defs: &[(pulseterm_core::model::OsProfile, &str, &str)] = &[
        (Linux, "uptime", "uptime"),
        (Linux, "disk", "df -h"),
        (Linux, "memory", "free -m"),
        (Linux, "top procs", "ps aux --sort=-%cpu | head -15"),
        (Linux, "listening", "ss -tulpn"),
        (Linux, "active conns", "ss -ntup state established"),
        (Linux, "last logins", "last -n 15"),
        (Linux, "failed auth", "lastb -n 15 2>/dev/null || journalctl -u ssh -u sshd -n 30 --no-pager 2>/dev/null | grep -iE 'failed|invalid' | tail -15"),
        (Linux, "who online", "w"),
        (Linux, "sudo users", "grep -E '^(sudo|wheel):' /etc/group 2>/dev/null; awk -F: '($3 == 0) {print \"Root UID 0:\", $1}' /etc/passwd"),
        (Linux, "firewall", "(command -v ufw >/dev/null && sudo ufw status verbose) || (command -v firewall-cmd >/dev/null && sudo firewall-cmd --list-all) || sudo iptables -L -n -v | head -30"),
        (Linux, "tmp check", "ls -la /tmp /dev/shm 2>/dev/null; ls -l /proc/*/exe 2>/dev/null | grep -E '\\(deleted\\)|/tmp|/dev/shm' | head -15"),
        (Linux, "suid files", "find /usr -perm -4000 -type f 2>/dev/null | head -25"),
        (Linux, "journal err", "journalctl -p err -n 50 --no-pager"),
        (CiscoIos, "no paging", "terminal length 0"),
        (CiscoIos, "int brief", "show ip interface brief"),
        (CiscoIos, "int status", "show interfaces status"),
        (CiscoIos, "vlans", "show vlan brief"),
        (CiscoIos, "cdp", "show cdp neighbors"),
        (CiscoIos, "version", "show version"),
        (CiscoIos, "logging", "show logging | last 50"),
        (CiscoNxos, "no paging", "terminal length 0"),
        (CiscoNxos, "int brief", "show interface brief"),
        (CiscoNxos, "vpc", "show vpc brief"),
        (CiscoNxos, "port-ch", "show port-channel summary"),
        (CiscoNxos, "lldp", "show lldp neighbors"),
        (CiscoNxos, "env", "show environment"),
        (KtNos, "no paging", "terminal length 0"),
        (KtNos, "interfaces", "show interface brief"),
        (KtNos, "vlans", "show vlan"),
        (KtNos, "ring", "show ring"),
        (KtNos, "version", "show version"),
        (Mikrotik, "resources", "/system resource print"),
        (Mikrotik, "interfaces", "/interface print"),
        (Mikrotik, "ip addr", "/ip address print"),
        (Mikrotik, "routes", "/ip route print"),
        (Mikrotik, "log", "/log print"),
    ];
    let macros = defs
        .iter()
        .enumerate()
        .map(|(i, (os, name, cmd))| Macro {
            id: pulseterm_core::new_id(),
            name: (*name).into(),
            os_profile: Some(*os),
            command: (*cmd).into(),
            send_enter: true,
            order: i as i64,
        })
        .collect();
    Workspace { macros, ..Default::default() }
}
