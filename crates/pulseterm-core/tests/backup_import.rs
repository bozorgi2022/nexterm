//! End-to-end: vault → encrypted backup → import into a second vault (merge & replace),
//! plus third-party importers feeding the merge engine.

use pulseterm_core::backup::{self, BackupPayload};
use pulseterm_core::crypto::KdfParams;
use pulseterm_core::import::{self, ImportKind};
use pulseterm_core::known_hosts::KnownHosts;
use pulseterm_core::merge::{merge, ImportBundle, MergeMode};
use pulseterm_core::model::{Credential, Folder, Macro, OsProfile, Session, Workspace};
use pulseterm_core::store::Store;
use pulseterm_core::vault::Vault;

fn new_store(dir: &std::path::Path, name: &str) -> Store {
    Store::new(Vault::create(&dir.join(name), "master-password-1", KdfParams::fast_for_tests()).unwrap())
}

fn seed(store: &mut Store) {
    let cred = store
        .upsert_credential(
            Credential { name: "Access switches".into(), username: "netadmin".into(), password: Some("Sw!tchPass".into()), shared: true, ..Default::default() },
            false,
        )
        .unwrap();
    let ws = Workspace {
        folders: vec![Folder { id: "f-core".into(), name: "Core".into(), parent_id: None, order: 0, ..Default::default() }],
        sessions: vec![Session {
            id: "s-core1".into(),
            name: "CORE-01".into(),
            host: "10.10.0.1".into(),
            folder_id: Some("f-core".into()),
            credential_id: Some(cred.id.clone()),
            os_profile: OsProfile::CiscoNxos,
            ..Default::default()
        }],
        macros: vec![Macro { id: "m1".into(), name: "int brief".into(), command: "show ip int brief".into(), os_profile: Some(OsProfile::CiscoNxos), send_enter: true, order: 0 }],
        ..Default::default()
    };
    store.save_workspace(&ws).unwrap();
    let mut kh = KnownHosts::default();
    kh.trust("10.10.0.1", 22, "ssh-ed25519", "SHA256:abc", 1);
    store.save_known_hosts(&kh).unwrap();
}

fn payload(store: &Store) -> BackupPayload {
    BackupPayload {
        workspace: store.workspace().unwrap(),
        credentials: store.credentials().unwrap(),
        known_hosts: Some(store.known_hosts().unwrap()),
        ..Default::default()
    }
}

fn apply(target: &mut Store, bundle: &ImportBundle, mode: MergeMode) -> pulseterm_core::merge::ImportPreview {
    let r = merge(&target.workspace().unwrap(), &target.credentials().unwrap(), &target.known_hosts().unwrap(), bundle, mode);
    target.save_workspace(&r.workspace).unwrap();
    match mode {
        MergeMode::Replace => target.replace_credentials(&r.credentials).unwrap(),
        MergeMode::Merge => target.put_credentials(&r.credentials).unwrap(),
    }
    target.save_known_hosts(&r.known_hosts).unwrap();
    r.preview
}

#[test]
fn backup_restore_into_new_vault_with_secrets() {
    let d = tempfile::tempdir().unwrap();
    let mut a = new_store(d.path(), "a.json");
    seed(&mut a);
    let file = backup::encrypt_backup(&payload(&a), "export-password", true, KdfParams::fast_for_tests()).unwrap();
    std::fs::write(d.path().join("backup.pulseterm"), &file).unwrap();

    let bytes = std::fs::read(d.path().join("backup.pulseterm")).unwrap();
    assert_eq!(ImportKind::detect("backup.pulseterm", &bytes), Some(ImportKind::PulsetermBackup));
    let p = backup::decrypt_backup(&bytes, "export-password").unwrap();

    let mut b = new_store(d.path(), "b.json");
    let bundle = ImportBundle { source: "backup".into(), workspace: p.workspace, credentials: p.credentials, known_hosts: p.known_hosts, ..Default::default() };
    let preview = apply(&mut b, &bundle, MergeMode::Merge);
    assert_eq!((preview.new_sessions, preview.new_folders, preview.new_credentials, preview.new_macros), (1, 1, 1, 1));

    let ws = b.workspace().unwrap();
    let s = &ws.sessions[0];
    let c = b.credential(s.credential_id.as_ref().unwrap()).unwrap().unwrap();
    assert_eq!(c.password.unwrap().expose(), "Sw!tchPass");
    assert_eq!(ws.folder_path(s.folder_id.as_deref()), vec!["Core"]);
    assert_eq!(b.known_hosts().unwrap().entries.len(), 1);

    // Importing the same backup again is idempotent.
    let again = apply(&mut b, &bundle, MergeMode::Merge);
    assert_eq!((again.new_sessions, again.unchanged_sessions, again.new_credentials), (0, 1, 0));
    assert_eq!(b.workspace().unwrap().sessions.len(), 1);
}

#[test]
fn backup_without_secrets_then_replace() {
    let d = tempfile::tempdir().unwrap();
    let mut a = new_store(d.path(), "a.json");
    seed(&mut a);
    let file = backup::encrypt_backup(&payload(&a), "export-password", false, KdfParams::fast_for_tests()).unwrap();
    let p = backup::decrypt_backup(&file, "export-password").unwrap();
    assert!(p.credentials.iter().all(|c| c.password.is_none()));

    let mut b = new_store(d.path(), "b.json");
    b.save_workspace(&Workspace { sessions: vec![Session { id: "old".into(), host: "1.1.1.1".into(), ..Default::default() }], ..Default::default() })
        .unwrap();
    let bundle = ImportBundle { workspace: p.workspace, credentials: p.credentials, ..Default::default() };
    let preview = apply(&mut b, &bundle, MergeMode::Replace);
    assert_eq!(preview.removed_sessions, 1);
    let ws = b.workspace().unwrap();
    assert_eq!(ws.sessions.len(), 1);
    assert_eq!(ws.sessions[0].host, "10.10.0.1");
    assert_eq!(b.credential_metas().unwrap()[0].username, "netadmin");
    assert!(!b.credential_metas().unwrap()[0].has_password);
}

#[test]
fn third_party_imports_merge_into_existing() {
    let d = tempfile::tempdir().unwrap();
    let mut s = new_store(d.path(), "v.json");
    seed(&mut s);

    let moba = "[Bookmarks_1]\nSubRep=Core\nImgNum=41\nCORE-01=#109#0%10.10.0.1%22%%%-1%-1%#MobaFont#0# #-1\nCORE-02=#109#0%10.10.0.2%22%%%-1%-1%#MobaFont#0# #-1\n";
    let bundle = import::parse(ImportKind::detect("sessions.mxtsessions", moba.as_bytes()).unwrap(), moba.as_bytes()).unwrap();
    let preview = apply(&mut s, &bundle, MergeMode::Merge);
    assert_eq!(preview.new_sessions, 1, "{preview:?}");
    assert_eq!(preview.new_folders, 0, "existing 'Core' folder reused");
    let ws = s.workspace().unwrap();
    assert_eq!(ws.sessions.len(), 2);
    // The existing session keeps its credential after being matched.
    let core1 = ws.sessions.iter().find(|x| x.host == "10.10.0.1").unwrap();
    assert!(core1.credential_id.is_some());

    let cfg = "Host jump\n  HostName 10.0.0.254\nHost inner\n  HostName 10.20.0.5\n  ProxyJump jump\n";
    let bundle = import::parse(ImportKind::detect("config", cfg.as_bytes()).unwrap(), cfg.as_bytes()).unwrap();
    apply(&mut s, &bundle, MergeMode::Merge);
    let ws = s.workspace().unwrap();
    let inner = ws.sessions.iter().find(|x| x.host == "10.20.0.5").unwrap();
    let jump = ws.sessions.iter().find(|x| x.host == "10.0.0.254").unwrap();
    assert_eq!(inner.jump_host_id.as_deref(), Some(jump.id.as_str()));

    // Plain exports never contain secrets.
    let json = backup::export_plain_json(&ws).unwrap();
    let csv = backup::export_csv(&ws).unwrap();
    assert!(!json.contains("Sw!tchPass") && !csv.contains("Sw!tchPass"));
    let raw_vault = std::fs::read_to_string(d.path().join("v.json")).unwrap();
    assert!(!raw_vault.contains("10.10.0.1") && !raw_vault.contains("Sw!tchPass"));
}
