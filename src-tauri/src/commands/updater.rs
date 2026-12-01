//! GitHub Releases self-updater: checks `bozorgi2022/nexterm` latest release,
//! verifies SHA-256 against `SHA256SUMS.txt`, downloads with live progress events,
//! and installs/replaces the running application on Windows and Linux.

use crate::error::{CmdError, CmdResult};
use futures::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;

const GITHUB_LATEST_URL: &str = "https://api.github.com/repos/bozorgi2022/nexterm/releases/latest";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub available: bool,
    pub release_name: String,
    pub release_notes: String,
    pub published_at: String,
    pub html_url: String,
    pub asset_name: Option<String>,
    pub asset_url: Option<String>,
    pub asset_size: u64,
    pub checksums_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    stage: String,
    downloaded: u64,
    total: u64,
    percent: u8,
    message: String,
}

#[derive(Debug, Deserialize)]
struct GhRelease {
    tag_name: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    html_url: String,
    #[serde(default)]
    assets: Vec<GhAsset>,
}

#[derive(Debug, Clone, Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    size: u64,
}

fn http_client() -> CmdResult<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent(format!("NexTerm/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| CmdError::new("update", format!("HTTP client error: {e}")))
}

/// Compare two semver strings like `"0.4.17"` and `"0.4.18"` (ignoring leading `v`).
pub(crate) fn is_newer_version(current: &str, latest: &str) -> bool {
    let parse = |s: &str| -> (u64, u64, u64) {
        let clean = s.trim().trim_start_matches(['v', 'V']);
        let core = clean.split('-').next().unwrap_or(clean);
        let mut parts = core.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
        (parts.next().unwrap_or(0), parts.next().unwrap_or(0), parts.next().unwrap_or(0))
    };
    parse(latest) > parse(current)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PlatformKind {
    Windows,
    LinuxAppImage,
    LinuxDeb,
    LinuxRpm,
    LinuxOther,
}

fn detect_platform() -> PlatformKind {
    #[cfg(target_os = "windows")]
    {
        return PlatformKind::Windows;
    }
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("APPIMAGE").is_some() {
            return PlatformKind::LinuxAppImage;
        }
        if let Ok(exe) = std::env::current_exe() {
            let s = exe.to_string_lossy();
            if s.starts_with("/usr/") {
                if Path::new("/usr/bin/dpkg").exists() {
                    return PlatformKind::LinuxDeb;
                }
                if Path::new("/usr/bin/rpm").exists() {
                    return PlatformKind::LinuxRpm;
                }
            }
        }
        return PlatformKind::LinuxOther;
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        PlatformKind::LinuxOther
    }
}

fn pick_asset_for<'a>(assets: &'a [GhAsset], kind: PlatformKind) -> Option<&'a GhAsset> {
    let find_matching = |pred: &dyn Fn(&str) -> bool| assets.iter().find(|a| pred(&a.name.to_ascii_lowercase()));

    match kind {
        PlatformKind::Windows => find_matching(&|n| n.ends_with("-online.exe"))
            .or_else(|| find_matching(&|n| n.ends_with("-offline.exe")))
            .or_else(|| find_matching(&|n| n.ends_with(".exe")))
            .or_else(|| find_matching(&|n| n.ends_with("-online.msi")))
            .or_else(|| find_matching(&|n| n.ends_with(".msi"))),
        PlatformKind::LinuxAppImage | PlatformKind::LinuxOther => find_matching(&|n| n.ends_with(".appimage"))
            .or_else(|| find_matching(&|n| n.ends_with(".deb")))
            .or_else(|| find_matching(&|n| n.ends_with(".rpm"))),
        PlatformKind::LinuxDeb => find_matching(&|n| n.ends_with(".deb"))
            .or_else(|| find_matching(&|n| n.ends_with(".appimage"))),
        PlatformKind::LinuxRpm => find_matching(&|n| n.ends_with(".rpm"))
            .or_else(|| find_matching(&|n| n.ends_with(".appimage"))),
    }
}

fn emit_progress(app: &AppHandle, stage: &str, downloaded: u64, total: u64, message: impl Into<String>) {
    let percent = if total > 0 {
        ((downloaded.saturating_mul(100)) / total).min(100) as u8
    } else if stage == "done" || stage == "restarting" {
        100
    } else {
        0
    };
    let _ = app.emit(
        "update-progress",
        UpdateProgress {
            stage: stage.to_string(),
            downloaded,
            total,
            percent,
            message: message.into(),
        },
    );
}

#[tauri::command]
pub async fn update_check() -> CmdResult<UpdateInfo> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = http_client()?;
    let resp = client
        .get(GITHUB_LATEST_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| CmdError::new("update", format!("Failed to reach GitHub: {e}")))?;

    if !resp.status().is_success() {
        return Err(CmdError::new(
            "update",
            format!("GitHub returned HTTP {}", resp.status().as_u16()),
        ));
    }

    let rel: GhRelease = resp
        .json()
        .await
        .map_err(|e| CmdError::new("update", format!("Invalid GitHub release JSON: {e}")))?;

    let latest = rel.tag_name.trim().trim_start_matches(['v', 'V']).to_string();
    let available = is_newer_version(&current, &latest);
    let picked = pick_asset_for(&rel.assets, detect_platform());
    let checksums = rel
        .assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("SHA256SUMS.txt"))
        .map(|a| a.browser_download_url.clone());

    Ok(UpdateInfo {
        current_version: current,
        latest_version: latest.clone(),
        available,
        release_name: rel.name.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| format!("v{latest}")),
        release_notes: rel.body.unwrap_or_default(),
        published_at: rel.published_at.unwrap_or_default(),
        html_url: rel.html_url,
        asset_name: picked.map(|a| a.name.clone()),
        asset_url: picked.map(|a| a.browser_download_url.clone()),
        asset_size: picked.map(|a| a.size).unwrap_or(0),
        checksums_url: checksums,
    })
}

async fn verify_sha256(client: &reqwest::Client, checksums_url: &str, asset_name: &str, actual_hex: &str) -> CmdResult<()> {
    let Ok(resp) = client.get(checksums_url).send().await else {
        return Ok(());
    };
    if !resp.status().is_success() {
        return Ok(());
    }
    let Ok(text) = resp.text().await else {
        return Ok(());
    };
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        if let (Some(expected), Some(name)) = (parts.next(), parts.next()) {
            let clean_name = name.trim_start_matches('*');
            if clean_name == asset_name {
                if !expected.eq_ignore_ascii_case(actual_hex) {
                    return Err(CmdError::new(
                        "update_checksum",
                        format!("SHA-256 mismatch for {asset_name} — download may be corrupted"),
                    ));
                }
                return Ok(());
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn update_install(
    app: AppHandle,
    asset_url: String,
    asset_name: String,
    checksums_url: Option<String>,
) -> CmdResult<String> {
    if !asset_url.starts_with("https://github.com/bozorgi2022/nexterm/")
        && !asset_url.starts_with("https://objects.githubusercontent.com/")
    {
        return Err(CmdError::new("update", "Untrusted update download URL"));
    }

    let safe_name = Path::new(&asset_name)
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| CmdError::new("update", "Invalid asset filename"))?
        .to_string();

    let tmp_dir = std::env::temp_dir().join("nexterm-update");
    std::fs::create_dir_all(&tmp_dir)
        .map_err(|e| CmdError::new("update", format!("Cannot create temp dir: {e}")))?;
    let dest_path = tmp_dir.join(&safe_name);

    emit_progress(&app, "downloading", 0, 0, format!("Downloading {safe_name}…"));

    let client = http_client()?;
    let resp = client
        .get(&asset_url)
        .send()
        .await
        .map_err(|e| CmdError::new("update", format!("Download failed: {e}")))?;

    if !resp.status().is_success() {
        return Err(CmdError::new(
            "update",
            format!("Download failed with HTTP {}", resp.status().as_u16()),
        ));
    }

    let total = resp.content_length().unwrap_or(0);
    let mut file = tokio::fs::File::create(&dest_path)
        .await
        .map_err(|e| CmdError::new("update", format!("Cannot write update file: {e}")))?;

    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 255;
    let mut stream = resp.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| CmdError::new("update", format!("Download interrupted: {e}")))?;
        hasher.update(&bytes);
        file.write_all(&bytes)
            .await
            .map_err(|e| CmdError::new("update", format!("Disk write error: {e}")))?;
        downloaded = downloaded.saturating_add(bytes.len() as u64);
        let pct = if total > 0 { ((downloaded * 100) / total).min(100) as u8 } else { 0 };
        if pct != last_pct {
            last_pct = pct;
            emit_progress(&app, "downloading", downloaded, total, format!("Downloading {safe_name}… {pct}%"));
        }
    }
    file.flush()
        .await
        .map_err(|e| CmdError::new("update", format!("Flush error: {e}")))?;
    drop(file);

    let actual_hex = format!("{:x}", hasher.finalize());
    if let Some(ref c_url) = checksums_url {
        emit_progress(&app, "verifying", downloaded, total, "Verifying SHA-256 checksum…");
        verify_sha256(&client, c_url, &safe_name, &actual_hex).await?;
    }

    emit_progress(&app, "installing", downloaded, total, "Installing update…");
    let outcome = apply_downloaded_update(&app, &dest_path, &safe_name)?;

    emit_progress(&app, "restarting", downloaded, total, outcome.clone());
    // Give the UI a moment to render the final status before exiting so replacement completes cleanly.
    let app_for_exit = app.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(700)).await;
        app_for_exit.exit(0);
    });

    Ok(outcome)
}

#[cfg(target_os = "windows")]
fn apply_downloaded_update(_app: &AppHandle, dest_path: &Path, safe_name: &str) -> CmdResult<String> {
    use std::process::Command;

    let lower = safe_name.to_ascii_lowercase();
    if lower.ends_with(".exe") {
        // Launch a detached helper batch script that waits for this process to exit,
        // runs the NSIS installer silently (/S) to replace the current installation,
        // and then relaunches the installed executable.
        let current_exe = std::env::current_exe().ok();
        let relaunch = current_exe
            .as_ref()
            .and_then(|p| p.to_str())
            .map(|p| format!("start \"\" \"{p}\""))
            .unwrap_or_default();
        let bat_path = dest_path.with_extension("update.bat");
        let script = format!(
            "@echo off\r\ntimeout /t 2 /nobreak >nul\r\n\"{}\" /S\r\n{}\r\ndel \"%~f0\"\r\n",
            dest_path.display(),
            relaunch
        );
        std::fs::write(&bat_path, script)
            .map_err(|e| CmdError::new("update", format!("Cannot write update launcher: {e}")))?;
        Command::new("cmd")
            .args(["/C", "start", "", "/min", bat_path.to_string_lossy().as_ref()])
            .spawn()
            .map_err(|e| CmdError::new("update", format!("Failed to start installer: {e}")))?;
        Ok("Installing update silently and restarting…".into())
    } else if lower.ends_with(".msi") {
        Command::new("msiexec")
            .args(["/i", dest_path.to_string_lossy().as_ref(), "/passive"])
            .spawn()
            .map_err(|e| CmdError::new("update", format!("Failed to start MSI installer: {e}")))?;
        Ok("Launching MSI updater…".into())
    } else {
        Err(CmdError::new("update", format!("Unsupported Windows package: {safe_name}")))
    }
}

#[cfg(target_os = "linux")]
fn apply_downloaded_update(app: &AppHandle, dest_path: &Path, safe_name: &str) -> CmdResult<String> {
    use std::os::unix::fs::PermissionsExt;
    use std::process::{Command, Stdio};

    let lower = safe_name.to_ascii_lowercase();
    if lower.ends_with(".appimage") {
        let mut perms = std::fs::metadata(dest_path)
            .map_err(|e| CmdError::new("update", format!("stat failed: {e}")))?
            .permissions();
        perms.set_mode(0o755);
        std::fs::set_permissions(dest_path, perms)
            .map_err(|e| CmdError::new("update", format!("chmod failed: {e}")))?;

        let target_path: PathBuf = if let Some(current_appimage) = std::env::var_os("APPIMAGE") {
            let current = PathBuf::from(current_appimage);
            let staged = current.with_extension("AppImage.new");
            std::fs::copy(dest_path, &staged)
                .map_err(|e| CmdError::new("update", format!("Failed to stage AppImage: {e}")))?;
            let mut p = std::fs::metadata(&staged)
                .map_err(|e| CmdError::new("update", format!("stat staged failed: {e}")))?
                .permissions();
            p.set_mode(0o755);
            let _ = std::fs::set_permissions(&staged, p);
            std::fs::rename(&staged, &current)
                .map_err(|e| CmdError::new("update", format!("Failed to replace AppImage: {e}")))?;
            let _ = std::fs::remove_file(dest_path);
            current
        } else {
            let updates_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir())
                .join("updates");
            std::fs::create_dir_all(&updates_dir)
                .map_err(|e| CmdError::new("update", format!("Cannot create updates dir: {e}")))?;
            let final_path = updates_dir.join(safe_name);
            std::fs::copy(dest_path, &final_path)
                .map_err(|e| CmdError::new("update", format!("Failed to save AppImage: {e}")))?;
            let mut p = std::fs::metadata(&final_path)
                .map_err(|e| CmdError::new("update", format!("stat failed: {e}")))?
                .permissions();
            p.set_mode(0o755);
            let _ = std::fs::set_permissions(&final_path, p);
            final_path
        };

        Command::new(&target_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| CmdError::new("update", format!("Failed to launch updated AppImage: {e}")))?;
        Ok("Updated AppImage installed — restarting…".into())
    } else if lower.ends_with(".deb") {
        let status = Command::new("pkexec")
            .args(["dpkg", "-i", dest_path.to_string_lossy().as_ref()])
            .status()
            .map_err(|e| CmdError::new("update", format!("Failed to run pkexec dpkg: {e}")))?;
        if !status.success() {
            return Err(CmdError::new("update", "Package installation was cancelled or failed"));
        }
        let _ = Command::new("pulseterm")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        Ok("DEB package installed — restarting…".into())
    } else if lower.ends_with(".rpm") {
        let status = Command::new("pkexec")
            .args(["rpm", "-Uvh", dest_path.to_string_lossy().as_ref()])
            .status()
            .map_err(|e| CmdError::new("update", format!("Failed to run pkexec rpm: {e}")))?;
        if !status.success() {
            return Err(CmdError::new("update", "RPM installation was cancelled or failed"));
        }
        let _ = Command::new("pulseterm")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        Ok("RPM package installed — restarting…".into())
    } else {
        Err(CmdError::new("update", format!("Unsupported Linux package: {safe_name}")))
    }
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn apply_downloaded_update(_app: &AppHandle, _dest_path: &Path, safe_name: &str) -> CmdResult<String> {
    Err(CmdError::new("update", format!("Automatic install not supported on this OS for {safe_name}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer_version("0.4.17", "0.4.18"));
        assert!(is_newer_version("0.4.17", "v0.5.0"));
        assert!(is_newer_version("0.4.17", "1.0.0"));
        assert!(!is_newer_version("0.4.18", "0.4.18"));
        assert!(!is_newer_version("0.4.18", "0.4.17"));
        assert!(!is_newer_version("1.0.0", "0.9.99"));
    }

    #[test]
    fn picks_best_asset_per_platform() {
        let assets = vec![
            GhAsset { name: "SHA256SUMS.txt".into(), browser_download_url: "u0".into(), size: 10 },
            GhAsset { name: "NexTerm_0.4.18_x64-setup-online.exe".into(), browser_download_url: "u1".into(), size: 100 },
            GhAsset { name: "NexTerm_0.4.18_amd64-linux.AppImage".into(), browser_download_url: "u2".into(), size: 200 },
            GhAsset { name: "NexTerm_0.4.18_amd64-linux.deb".into(), browser_download_url: "u3".into(), size: 150 },
        ];
        assert_eq!(pick_asset_for(&assets, PlatformKind::Windows).unwrap().name, "NexTerm_0.4.18_x64-setup-online.exe");
        assert_eq!(pick_asset_for(&assets, PlatformKind::LinuxAppImage).unwrap().name, "NexTerm_0.4.18_amd64-linux.AppImage");
        assert_eq!(pick_asset_for(&assets, PlatformKind::LinuxDeb).unwrap().name, "NexTerm_0.4.18_amd64-linux.deb");
    }
}
