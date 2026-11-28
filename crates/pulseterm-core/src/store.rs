//! Typed application store on top of [`Vault`].

use crate::configs::{self, ConfigIndex, ConfigMeta, ConfigVersion};
use crate::known_hosts::KnownHosts;
use crate::model::{Credential, CredentialMeta, Workspace};
use crate::vault::Vault;
use crate::{Error, Result};

pub const KIND_WORKSPACE: &str = "workspace";
pub const KIND_KNOWN_HOSTS: &str = "known_hosts";
pub const KIND_CREDENTIAL: &str = "credential";
pub const KIND_CONFIG: &str = "config";
pub const KIND_CONFIG_INDEX: &str = "config_index";
const ID_WORKSPACE: &str = "workspace";
const ID_KNOWN_HOSTS: &str = "known_hosts";
const ID_CONFIG_INDEX: &str = "config_index";

fn cred_record_id(id: &str) -> String {
    format!("cred:{id}")
}

fn config_record_id(id: &str) -> String {
    format!("cfg:{id}")
}

#[derive(Debug)]
pub struct Store {
    pub vault: Vault,
}

impl Store {
    pub fn new(vault: Vault) -> Self {
        Store { vault }
    }

    pub fn workspace(&self) -> Result<Workspace> {
        Ok(self.vault.get(ID_WORKSPACE)?.unwrap_or_default())
    }

    pub fn save_workspace(&mut self, ws: &Workspace) -> Result<()> {
        for s in &ws.sessions {
            s.validate()?;
        }
        self.vault.put(ID_WORKSPACE, KIND_WORKSPACE, ws)
    }

    pub fn known_hosts(&self) -> Result<KnownHosts> {
        Ok(self.vault.get(ID_KNOWN_HOSTS)?.unwrap_or_default())
    }

    pub fn save_known_hosts(&mut self, kh: &KnownHosts) -> Result<()> {
        self.vault.put(ID_KNOWN_HOSTS, KIND_KNOWN_HOSTS, kh)
    }

    pub fn credentials(&self) -> Result<Vec<Credential>> {
        let mut out = Vec::new();
        for rid in self.vault.ids_of_kind(KIND_CREDENTIAL) {
            if let Some(c) = self.vault.get::<Credential>(&rid)? {
                out.push(c);
            }
        }
        out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        Ok(out)
    }

    pub fn credential_metas(&self) -> Result<Vec<CredentialMeta>> {
        Ok(self.credentials()?.iter().map(Credential::meta).collect())
    }

    pub fn credential(&self, id: &str) -> Result<Option<Credential>> {
        self.vault.get(&cred_record_id(id))
    }

    /// Insert or update. Secret fields set to `None` in `update` keep their old value
    /// unless `clear_missing` is true (so the UI never needs to read secrets back).
    pub fn upsert_credential(&mut self, mut update: Credential, clear_missing: bool) -> Result<CredentialMeta> {
        if update.id.is_empty() {
            update.id = crate::new_id();
        }
        if update.name.trim().is_empty() {
            return Err(Error::Validation("credential name is required".into()));
        }
        if !clear_missing {
            if let Some(old) = self.credential(&update.id)? {
                if update.password.is_none() {
                    update.password = old.password.clone();
                }
                if update.private_key.is_none() {
                    update.private_key = old.private_key.clone();
                }
                if update.passphrase.is_none() {
                    update.passphrase = old.passphrase.clone();
                }
                if update.enable_password.is_none() {
                    update.enable_password = old.enable_password.clone();
                }
            }
        }
        self.vault.put(&cred_record_id(&update.id), KIND_CREDENTIAL, &update)?;
        Ok(update.meta())
    }

    pub fn delete_credential(&mut self, id: &str) -> Result<bool> {
        let removed = self.vault.delete(&cred_record_id(id))?;
        if removed {
            // Detach sessions that referenced it.
            let mut ws = self.workspace()?;
            let mut changed = false;
            for s in ws.sessions.iter_mut().filter(|s| s.credential_id.as_deref() == Some(id)) {
                s.credential_id = None;
                changed = true;
            }
            if changed {
                self.save_workspace(&ws)?;
            }
        }
        Ok(removed)
    }

    pub fn replace_credentials(&mut self, creds: &[Credential]) -> Result<()> {
        let items: Vec<(String, Credential)> = creds.iter().map(|c| (cred_record_id(&c.id), c.clone())).collect();
        self.vault.replace_kind(KIND_CREDENTIAL, &items)
    }

    pub fn put_credentials(&mut self, creds: &[Credential]) -> Result<()> {
        let items: Vec<(String, String, Credential)> =
            creds.iter().map(|c| (cred_record_id(&c.id), KIND_CREDENTIAL.to_string(), c.clone())).collect();
        self.vault.put_many(&items)
    }

    // ---- configuration backups -------------------------------------------------

    pub fn config_index(&self) -> Result<ConfigIndex> {
        Ok(self.vault.get(ID_CONFIG_INDEX)?.unwrap_or_default())
    }

    pub fn config_version(&self, id: &str) -> Result<Option<ConfigVersion>> {
        self.vault.get(&config_record_id(id))
    }

    /// Store a captured configuration. Returns `(stored, meta)`: when the normalized
    /// text equals the device's latest version nothing new is stored. Keeps at most
    /// `keep` versions per device (oldest are deleted).
    pub fn save_config(&mut self, session_id: &str, command: &str, text: &str, now: u64, keep: usize) -> Result<(bool, ConfigMeta)> {
        let mut index = self.config_index()?;
        let hash = configs::fingerprint(text);
        let latest = index.for_session(session_id).first().map(|m| (*m).clone());
        if let Some(l) = &latest {
            if l.hash == hash {
                return Ok((false, l.clone()));
            }
        }
        let (added, removed) = match &latest {
            Some(l) => match self.config_version(&l.id)? {
                Some(prev) => {
                    let s = crate::diff::stats(&configs::diff_versions(&prev.text, text));
                    (s.added, s.removed)
                }
                None => (0, 0),
            },
            None => (0, 0),
        };
        let meta = ConfigMeta {
            id: crate::new_id(),
            session_id: session_id.to_owned(),
            taken_at: now,
            command: command.to_owned(),
            hash,
            lines: text.lines().count(),
            bytes: text.len(),
            added,
            removed,
        };
        index.entries.push(meta.clone());
        let mut stale: Vec<String> = index.for_session(session_id).iter().skip(keep.max(1)).map(|m| m.id.clone()).collect();
        index.entries.retain(|e| !stale.contains(&e.id));
        self.vault.put_many(&[(config_record_id(&meta.id), KIND_CONFIG.to_string(), ConfigVersion { meta: meta.clone(), text: text.to_owned() })])?;
        for id in stale.drain(..) {
            self.vault.delete(&config_record_id(&id))?;
        }
        self.vault.put(ID_CONFIG_INDEX, KIND_CONFIG_INDEX, &index)?;
        Ok((true, meta))
    }

    pub fn delete_config(&mut self, id: &str) -> Result<bool> {
        let mut index = self.config_index()?;
        let before = index.entries.len();
        index.entries.retain(|e| e.id != id);
        self.vault.delete(&config_record_id(id))?;
        self.vault.put(ID_CONFIG_INDEX, KIND_CONFIG_INDEX, &index)?;
        Ok(before != index.entries.len())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crypto::KdfParams;
    use crate::model::Session;

    fn store() -> (tempfile::TempDir, Store) {
        let d = tempfile::tempdir().unwrap();
        let v = Vault::create(&d.path().join("v.json"), "master-password", KdfParams::fast_for_tests()).unwrap();
        (d, Store::new(v))
    }

    #[test]
    fn upsert_preserves_secrets() {
        let (_d, mut s) = store();
        let meta = s
            .upsert_credential(
                Credential { name: "Switches".into(), username: "admin".into(), password: Some("pw1".into()), shared: true, ..Default::default() },
                false,
            )
            .unwrap();
        // UI updates the username without re-sending the password.
        s.upsert_credential(Credential { id: meta.id.clone(), name: "Switches".into(), username: "netops".into(), ..Default::default() }, false)
            .unwrap();
        let c = s.credential(&meta.id).unwrap().unwrap();
        assert_eq!(c.username, "netops");
        assert_eq!(c.password.unwrap().expose(), "pw1");
    }

    #[test]
    fn delete_detaches_sessions() {
        let (_d, mut s) = store();
        let meta = s.upsert_credential(Credential { name: "c".into(), ..Default::default() }, false).unwrap();
        let mut ws = Workspace::default();
        ws.sessions.push(Session { id: "s".into(), host: "h".into(), credential_id: Some(meta.id.clone()), ..Default::default() });
        s.save_workspace(&ws).unwrap();
        assert!(s.delete_credential(&meta.id).unwrap());
        assert_eq!(s.workspace().unwrap().sessions[0].credential_id, None);
        assert!(s.credential_metas().unwrap().is_empty());
    }

    #[test]
    fn config_versions_dedupe_diff_and_prune() {
        let (d, mut s) = store();
        let v1 = "! Last configuration change at 10:00\nhostname sw1\ninterface Gi1\n description a\nend";
        let (stored, m1) = s.save_config("sess", "show running-config", v1, 100, 2).unwrap();
        assert!(stored);
        // Only a volatile line changed → not stored again.
        let (stored, same) = s.save_config("sess", "show running-config", &v1.replace("10:00", "11:00"), 200, 2).unwrap();
        assert!(!stored);
        assert_eq!(same.id, m1.id);
        let v2 = v1.replace("description a", "description b");
        let (_, m2) = s.save_config("sess", "show running-config", &v2, 300, 2).unwrap();
        assert_eq!((m2.added, m2.removed), (1, 1));
        let (_, m3) = s.save_config("sess", "show running-config", &v2.replace("hostname sw1", "hostname sw9"), 400, 2).unwrap();
        let idx = s.config_index().unwrap();
        let ids: Vec<&str> = idx.for_session("sess").iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, vec![m3.id.as_str(), m2.id.as_str()], "keep=2 pruned the oldest");
        assert!(s.config_version(&m1.id).unwrap().is_none());
        assert_eq!(s.config_version(&m2.id).unwrap().unwrap().text, v2);
        assert!(s.delete_config(&m2.id).unwrap());
        assert_eq!(s.config_index().unwrap().entries.len(), 1);
        let raw = std::fs::read_to_string(d.path().join("v.json")).unwrap();
        assert!(!raw.contains("hostname"), "configs are encrypted at rest");
    }

    #[test]
    fn invalid_session_rejected() {
        let (_d, mut s) = store();
        let mut ws = Workspace::default();
        ws.sessions.push(Session { id: "s".into(), host: "".into(), ..Default::default() });
        assert!(s.save_workspace(&ws).is_err());
    }
}
