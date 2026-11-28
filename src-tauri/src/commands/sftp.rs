//! SFTP side panel: browse, upload, download, mkdir, rename, delete — over the
//! already-authenticated SSH connection of a terminal tab.

use crate::connection::Connection;
use crate::error::{CmdError, CmdResult};
use crate::state::AppState;
use russh_sftp::client::SftpSession;
use serde::Serialize;
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

async fn sftp(conn: &Connection) -> CmdResult<Arc<SftpSession>> {
    let mut guard = conn.sftp.lock().await;
    if let Some(s) = guard.as_ref() {
        return Ok(s.clone());
    }
    let link = conn.ssh.lock().await.clone().ok_or_else(|| CmdError::new("sftp", "SFTP needs an SSH connection"))?;
    let ch = link.handle.channel_open_session().await?;
    ch.request_subsystem(true, "sftp").await?;
    let s = Arc::new(SftpSession::new(ch.into_stream()).await?);
    *guard = Some(s.clone());
    Ok(s)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub mtime: u64,
    pub permissions: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpListing {
    pub path: String,
    pub entries: Vec<SftpEntry>,
}

fn join(dir: &str, name: &str) -> String {
    if dir.ends_with('/') {
        format!("{dir}{name}")
    } else {
        format!("{dir}/{name}")
    }
}

fn mode_string(mode: u32, is_dir: bool) -> String {
    let mut s = String::with_capacity(10);
    s.push(if is_dir { 'd' } else { '-' });
    for shift in [6, 3, 0] {
        let bits = (mode >> shift) & 0o7;
        s.push(if bits & 4 != 0 { 'r' } else { '-' });
        s.push(if bits & 2 != 0 { 'w' } else { '-' });
        s.push(if bits & 1 != 0 { 'x' } else { '-' });
    }
    s
}

#[tauri::command]
pub async fn sftp_list(app: AppHandle, conn_id: String, path: String) -> CmdResult<SftpListing> {
    let conn = app.state::<AppState>().connection(&conn_id)?;
    let s = sftp(&conn).await?;
    let path = s.canonicalize(if path.is_empty() { "." } else { path.as_str() }).await?;
    let mut entries: Vec<SftpEntry> = s
        .read_dir(path.clone())
        .await?
        .filter(|e| e.file_name() != "." && e.file_name() != "..")
        .map(|e| {
            let meta = e.metadata();
            let is_dir = e.file_type().is_dir();
            SftpEntry {
                path: join(&path, &e.file_name()),
                name: e.file_name(),
                is_dir,
                size: meta.size.unwrap_or(0),
                mtime: meta.mtime.unwrap_or(0) as u64,
                permissions: mode_string(meta.permissions.unwrap_or(0), is_dir),
            }
        })
        .collect();
    entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(SftpListing { path, entries })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    transfer_id: String,
    conn_id: String,
    name: String,
    direction: &'static str,
    done: u64,
    total: u64,
    finished: bool,
    error: Option<String>,
}

const CHUNK: usize = 256 * 1024;

async fn pump<R, W>(app: &AppHandle, mut p: Progress, mut r: R, mut w: W) -> CmdResult<()>
where
    R: tokio::io::AsyncRead + Unpin,
    W: tokio::io::AsyncWrite + Unpin,
{
    let mut buf = vec![0u8; CHUNK];
    let mut last = Instant::now();
    loop {
        let n = r.read(&mut buf).await?;
        if n == 0 {
            break;
        }
        w.write_all(&buf[..n]).await?;
        p.done += n as u64;
        if last.elapsed().as_millis() > 150 {
            let _ = app.emit("sftp-progress", p.clone());
            last = Instant::now();
        }
    }
    w.flush().await?;
    w.shutdown().await?;
    p.finished = true;
    let _ = app.emit("sftp-progress", p);
    Ok(())
}

fn emit_error(app: &AppHandle, mut p: Progress, e: &CmdError) {
    p.finished = true;
    p.error = Some(e.message.clone());
    let _ = app.emit("sftp-progress", p);
}

#[tauri::command]
pub async fn sftp_download(app: AppHandle, conn_id: String, remote: String, local: String) -> CmdResult<String> {
    let conn = app.state::<AppState>().connection(&conn_id)?;
    let s = sftp(&conn).await?;
    let total = s.metadata(remote.clone()).await?.size.unwrap_or(0);
    let p = Progress {
        transfer_id: pulseterm_core::new_id(),
        conn_id,
        name: remote.rsplit('/').next().unwrap_or(&remote).to_owned(),
        direction: "download",
        done: 0,
        total,
        finished: false,
        error: None,
    };
    let id = p.transfer_id.clone();
    let result = async {
        let r = s.open(remote.clone()).await?;
        let w = tokio::fs::File::create(&local).await?;
        pump(&app, p.clone(), r, w).await
    }
    .await;
    if let Err(e) = &result {
        emit_error(&app, p, e);
    }
    result.map(|_| id)
}

#[tauri::command]
pub async fn sftp_upload(app: AppHandle, conn_id: String, local: String, remote_dir: String) -> CmdResult<String> {
    let conn = app.state::<AppState>().connection(&conn_id)?;
    let s = sftp(&conn).await?;
    let name = std::path::Path::new(&local)
        .file_name()
        .map(|f| f.to_string_lossy().into_owned())
        .ok_or_else(|| CmdError::new("validation", "invalid local file"))?;
    let total = tokio::fs::metadata(&local).await?.len();
    let p = Progress {
        transfer_id: pulseterm_core::new_id(),
        conn_id,
        name: name.clone(),
        direction: "upload",
        done: 0,
        total,
        finished: false,
        error: None,
    };
    let id = p.transfer_id.clone();
    let result = async {
        let r = tokio::fs::File::open(&local).await?;
        let w = s.create(join(&remote_dir, &name)).await?;
        pump(&app, p.clone(), r, w).await
    }
    .await;
    if let Err(e) = &result {
        emit_error(&app, p, e);
    }
    result.map(|_| id)
}

#[tauri::command]
pub async fn sftp_mkdir(state: State<'_, AppState>, conn_id: String, path: String) -> CmdResult<()> {
    let conn = state.connection(&conn_id)?;
    Ok(sftp(&conn).await?.create_dir(path).await?)
}

#[tauri::command]
pub async fn sftp_remove(state: State<'_, AppState>, conn_id: String, path: String, is_dir: bool) -> CmdResult<()> {
    let conn = state.connection(&conn_id)?;
    let s = sftp(&conn).await?;
    if is_dir {
        s.remove_dir(path).await?;
    } else {
        s.remove_file(path).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn sftp_rename(state: State<'_, AppState>, conn_id: String, from: String, to: String) -> CmdResult<()> {
    let conn = state.connection(&conn_id)?;
    Ok(sftp(&conn).await?.rename(from, to).await?)
}

#[cfg(test)]
mod tests {
    #[test]
    fn mode_strings() {
        assert_eq!(super::mode_string(0o755, true), "drwxr-xr-x");
        assert_eq!(super::mode_string(0o640, false), "-rw-r-----");
        assert_eq!(super::join("/", "a"), "/a");
        assert_eq!(super::join("/home/u", "a"), "/home/u/a");
    }
}
