//! Merge / Replace of imported data, with a preview computed before applying.

use crate::known_hosts::KnownHosts;
use crate::model::{Credential, Session, Workspace};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// The normalized result of any importer.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ImportBundle {
    pub source: String,
    pub workspace: Workspace,
    pub credentials: Vec<Credential>,
    pub known_hosts: Option<KnownHosts>,
    pub warnings: Vec<String>,
    /// Private key files referenced by the source (e.g. `IdentityFile`), keyed by
    /// incoming session id. The application may load them into private credentials.
    pub key_files: Vec<KeyFileRef>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyFileRef {
    pub session_id: String,
    pub path: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MergeMode {
    Merge,
    Replace,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ItemAction {
    New,
    Update,
    Unchanged,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewItem {
    pub name: String,
    pub host: String,
    pub folder: String,
    pub action: ItemAction,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub source: String,
    pub new_folders: usize,
    pub new_sessions: usize,
    pub updated_sessions: usize,
    pub unchanged_sessions: usize,
    pub removed_sessions: usize,
    pub new_macros: usize,
    pub new_credentials: usize,
    pub updated_credentials: usize,
    pub items: Vec<PreviewItem>,
    pub warnings: Vec<String>,
}

#[derive(Clone, Debug)]
pub struct MergeResult {
    pub workspace: Workspace,
    pub credentials: Vec<Credential>,
    pub known_hosts: KnownHosts,
    pub preview: ImportPreview,
}

fn same_ignoring_order(a: &Session, b: &Session) -> bool {
    let mut a = a.clone();
    a.order = b.order;
    &a == b
}

pub fn merge(
    current: &Workspace,
    current_creds: &[Credential],
    current_kh: &KnownHosts,
    bundle: &ImportBundle,
    mode: MergeMode,
) -> MergeResult {
    let mut preview = ImportPreview { source: bundle.source.clone(), warnings: bundle.warnings.clone(), ..Default::default() };

    if mode == MergeMode::Replace {
        let mut ws = bundle.workspace.clone();
        ws.sessions.retain(|s| match s.validate() {
            Ok(()) => true,
            Err(e) => {
                preview.warnings.push(format!("skipped: {e}"));
                false
            }
        });
        preview.new_folders = ws.folders.len();
        preview.new_sessions = ws.sessions.len();
        preview.removed_sessions = current.sessions.len();
        preview.new_macros = ws.macros.len();
        preview.new_credentials = bundle.credentials.len();
        preview.items = ws
            .sessions
            .iter()
            .map(|s| PreviewItem {
                name: s.name.clone(),
                host: s.host.clone(),
                folder: ws.folder_path(s.folder_id.as_deref()).join("/"),
                action: ItemAction::New,
            })
            .collect();
        return MergeResult {
            workspace: ws,
            credentials: bundle.credentials.clone(),
            known_hosts: bundle.known_hosts.clone().unwrap_or_default(),
            preview,
        };
    }

    let mut ws = current.clone();
    let incoming = &bundle.workspace;

    // 1. Folders, matched by name path.
    let before = ws.folders.len();
    let mut folder_map: HashMap<String, Option<String>> = HashMap::new();
    for f in &incoming.folders {
        let path = incoming.folder_path(Some(&f.id));
        folder_map.insert(f.id.clone(), ws.ensure_folder_path(&path));
    }
    preview.new_folders = ws.folders.len() - before;

    // 2. Credentials, matched by id.
    let mut creds: Vec<Credential> = current_creds.to_vec();
    for c in &bundle.credentials {
        match creds.iter_mut().find(|x| x.id == c.id) {
            Some(existing) => {
                if existing != c {
                    // Do not wipe secrets with a secret-less backup.
                    let mut merged = c.clone();
                    if merged.password.is_none() {
                        merged.password = existing.password.clone();
                    }
                    if merged.private_key.is_none() {
                        merged.private_key = existing.private_key.clone();
                    }
                    if merged.passphrase.is_none() {
                        merged.passphrase = existing.passphrase.clone();
                    }
                    if merged.enable_password.is_none() {
                        merged.enable_password = existing.enable_password.clone();
                    }
                    if &merged != existing {
                        *existing = merged;
                        preview.updated_credentials += 1;
                    }
                }
            }
            None => {
                creds.push(c.clone());
                preview.new_credentials += 1;
            }
        }
    }

    // Folder color / default credential travel with the import (only fill blanks,
    // and only reference credentials that exist after the merge).
    for f in &incoming.folders {
        let Some(Some(target)) = folder_map.get(&f.id) else { continue };
        if let Some(tf) = ws.folders.iter_mut().find(|x| &x.id == target) {
            if tf.color.is_none() {
                tf.color = f.color.clone();
            }
            if tf.default_credential_id.is_none() {
                tf.default_credential_id = f.default_credential_id.clone().filter(|c| creds.iter().any(|x| &x.id == c));
            }
        }
    }

    // 3. Sessions, matched by id, then by (protocol, host, port, username).
    let mut id_map: HashMap<String, String> = HashMap::new();
    let mut next_order = ws.sessions.iter().map(|s| s.order).max().unwrap_or(-1) + 1;
    let mut touched: Vec<String> = Vec::new();
    for inc in &incoming.sessions {
        if let Err(e) = inc.validate() {
            preview.warnings.push(format!("skipped: {e}"));
            continue;
        }
        let mut s = inc.clone();
        s.folder_id = s.folder_id.as_ref().and_then(|f| folder_map.get(f).cloned().flatten());
        if let Some(cid) = &s.credential_id {
            if !creds.iter().any(|c| &c.id == cid) {
                s.credential_id = None;
            }
        }
        let pos = ws
            .sessions
            .iter()
            .position(|x| x.id == inc.id && !inc.id.is_empty())
            .or_else(|| ws.sessions.iter().position(|x| x.identity() == inc.identity() && !touched.contains(&x.id)));
        let folder = ws.folder_path(s.folder_id.as_deref()).join("/");
        match pos {
            Some(i) => {
                let existing = &ws.sessions[i];
                s.id = existing.id.clone();
                s.order = existing.order;
                if s.credential_id.is_none() {
                    s.credential_id = existing.credential_id.clone();
                }
                if s.jump_host_id.is_none() {
                    s.jump_host_id = existing.jump_host_id.clone();
                }
                let action = if same_ignoring_order(&s, existing) { ItemAction::Unchanged } else { ItemAction::Update };
                match action {
                    ItemAction::Unchanged => preview.unchanged_sessions += 1,
                    _ => preview.updated_sessions += 1,
                }
                preview.items.push(PreviewItem { name: s.name.clone(), host: s.host.clone(), folder, action });
                id_map.insert(inc.id.clone(), s.id.clone());
                touched.push(s.id.clone());
                ws.sessions[i] = s;
            }
            None => {
                if s.id.is_empty() || ws.sessions.iter().any(|x| x.id == s.id) {
                    s.id = crate::new_id();
                }
                s.order = next_order;
                next_order += 1;
                preview.new_sessions += 1;
                preview.items.push(PreviewItem { name: s.name.clone(), host: s.host.clone(), folder, action: ItemAction::New });
                id_map.insert(inc.id.clone(), s.id.clone());
                touched.push(s.id.clone());
                ws.sessions.push(s);
            }
        }
    }
    // Jump host references point to incoming ids; remap them.
    for s in ws.sessions.iter_mut().filter(|s| touched.contains(&s.id)) {
        if let Some(j) = &s.jump_host_id {
            if let Some(mapped) = id_map.get(j) {
                s.jump_host_id = Some(mapped.clone());
            }
        }
    }
    let all_ids: Vec<String> = ws.sessions.iter().map(|s| s.id.clone()).collect();
    for s in ws.sessions.iter_mut() {
        if s.jump_host_id.as_ref().is_some_and(|j| !all_ids.contains(j) || j == &s.id) {
            s.jump_host_id = None;
        }
    }

    // 4. Macros, matched by id or (name, os_profile).
    for m in &incoming.macros {
        let pos = ws.macros.iter().position(|x| x.id == m.id || (x.name == m.name && x.os_profile == m.os_profile));
        match pos {
            Some(i) => {
                let id = ws.macros[i].id.clone();
                ws.macros[i] = m.clone();
                ws.macros[i].id = id;
            }
            None => {
                let mut m = m.clone();
                if m.id.is_empty() || ws.macros.iter().any(|x| x.id == m.id) {
                    m.id = crate::new_id();
                }
                ws.macros.push(m);
                preview.new_macros += 1;
            }
        }
    }

    let mut kh = current_kh.clone();
    if let Some(inc) = &bundle.known_hosts {
        kh.merge(inc);
    }

    MergeResult { workspace: ws, credentials: creds, known_hosts: kh, preview }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Folder, Macro};

    fn sess(id: &str, host: &str, folder: Option<&str>) -> Session {
        Session { id: id.into(), name: host.into(), host: host.into(), folder_id: folder.map(Into::into), ..Default::default() }
    }

    fn current() -> Workspace {
        Workspace {
            folders: vec![Folder { id: "cur-f".into(), name: "Core".into(), parent_id: None, order: 0, ..Default::default() }],
            sessions: vec![sess("a", "10.0.0.1", Some("cur-f")), sess("b", "10.0.0.2", None)],
            ..Default::default()
        }
    }

    #[test]
    fn merge_dedupes_and_maps_folders() {
        let mut inc = Workspace {
            folders: vec![
                Folder { id: "x".into(), name: "core".into(), parent_id: None, order: 0, ..Default::default() },
                Folder { id: "y".into(), name: "Floor3".into(), parent_id: Some("x".into()), order: 0, ..Default::default() },
            ],
            sessions: vec![
                sess("i1", "10.0.0.1", Some("x")), // same identity as "a" → unchanged
                sess("i2", "10.0.0.9", Some("y")), // new
                sess("i3", "10.0.0.2", None),      // identity of "b" but changed
                sess("i4", "", None),              // invalid
            ],
            macros: vec![Macro { id: "m".into(), name: "ver".into(), command: "show version".into(), ..Default::default() }],
            ..Default::default()
        };
        inc.sessions[2].description = "changed".into();
        inc.sessions[1].jump_host_id = Some("i1".into());
        let bundle = ImportBundle { source: "test".into(), workspace: inc, ..Default::default() };
        let r = merge(&current(), &[], &KnownHosts::default(), &bundle, MergeMode::Merge);
        let p = &r.preview;
        assert_eq!((p.new_sessions, p.updated_sessions, p.unchanged_sessions), (1, 1, 1));
        assert_eq!(p.new_folders, 1, "'core' reused case-insensitively, 'Floor3' created");
        assert_eq!(p.new_macros, 1);
        assert_eq!(p.warnings.len(), 1);
        assert_eq!(r.workspace.sessions.len(), 3);
        let new = r.workspace.sessions.iter().find(|s| s.host == "10.0.0.9").unwrap();
        assert_eq!(r.workspace.folder_path(new.folder_id.as_deref()), vec!["Core", "Floor3"]);
        assert_eq!(new.jump_host_id.as_deref(), Some("a"), "jump host remapped to existing session");
        assert_eq!(new.order, 1);
        let b = r.workspace.sessions.iter().find(|s| s.id == "b").unwrap();
        assert_eq!(b.description, "changed");
    }

    #[test]
    fn merge_keeps_existing_secrets() {
        let cur = vec![Credential { id: "c".into(), name: "n".into(), password: Some("old".into()), ..Default::default() }];
        let bundle = ImportBundle {
            credentials: vec![Credential { id: "c".into(), name: "renamed".into(), ..Default::default() }],
            ..Default::default()
        };
        let r = merge(&Workspace::default(), &cur, &KnownHosts::default(), &bundle, MergeMode::Merge);
        assert_eq!(r.credentials[0].name, "renamed");
        assert_eq!(r.credentials[0].password.as_ref().unwrap().expose(), "old");
        assert_eq!(r.preview.updated_credentials, 1);
    }

    #[test]
    fn replace_mode() {
        let bundle = ImportBundle {
            workspace: Workspace { sessions: vec![sess("z", "192.168.1.1", None)], ..Default::default() },
            ..Default::default()
        };
        let r = merge(&current(), &[], &KnownHosts::default(), &bundle, MergeMode::Replace);
        assert_eq!(r.workspace.sessions.len(), 1);
        assert_eq!(r.preview.removed_sessions, 2);
        assert_eq!(r.preview.new_sessions, 1);
    }
}
