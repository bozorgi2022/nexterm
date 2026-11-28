//! Encrypted, file-backed record store.
//!
//! ```text
//! master password --Argon2id(salt)--> KEK --AES-256-GCM--> wrapped DEK
//! DEK --AES-256-GCM(fresh nonce per write, AAD = format|version|id|kind)--> record
//! ```
//! Nothing is ever written to disk in plaintext. Writes are atomic
//! (temp file + rename). The DEK is held in a zeroizing buffer and wiped on lock.

use crate::crypto::{self, KdfParams, SealedBox, SecretKey, KEY_LEN};
use crate::{Error, Result};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use zeroize::Zeroizing;

pub const VAULT_FORMAT: &str = "pulseterm-vault";
pub const VAULT_VERSION: u32 = 1;
const CHECK_ID: &str = "__check__";
const CHECK_PLAINTEXT: &[u8] = b"pulseterm-vault-check-v1";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct VaultRecord {
    pub kind: String,
    pub sealed: SealedBox,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultFile {
    pub format: String,
    pub version: u32,
    pub kdf: KdfParams,
    pub wrapped_dek: SealedBox,
    pub records: BTreeMap<String, VaultRecord>,
}

pub struct Vault {
    path: PathBuf,
    file: VaultFile,
    dek: Option<SecretKey>,
}

impl std::fmt::Debug for Vault {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Vault")
            .field("path", &self.path)
            .field("unlocked", &self.dek.is_some())
            .field("records", &self.file.records.len())
            .finish()
    }
}

fn kek_aad() -> Vec<u8> {
    format!("{VAULT_FORMAT}|v{VAULT_VERSION}|dek").into_bytes()
}

fn record_aad(id: &str, kind: &str) -> Vec<u8> {
    format!("{VAULT_FORMAT}|v{VAULT_VERSION}|{id}|{kind}").into_bytes()
}

impl Vault {
    pub fn exists(path: &Path) -> bool {
        path.is_file()
    }

    /// Create a new vault (unlocked) protected by `master`.
    pub fn create(path: &Path, master: &str, kdf: KdfParams) -> Result<Self> {
        if Self::exists(path) {
            return Err(Error::AlreadyExists);
        }
        validate_master(master)?;
        let kek = kdf.derive(master.as_bytes())?;
        let dek = crypto::random_key()?;
        let wrapped_dek = crypto::seal(&kek, dek.as_ref(), &kek_aad())?;
        let mut v = Vault {
            path: path.to_owned(),
            file: VaultFile {
                format: VAULT_FORMAT.into(),
                version: VAULT_VERSION,
                kdf,
                wrapped_dek,
                records: BTreeMap::new(),
            },
            dek: Some(dek),
        };
        v.write_check()?;
        v.save()?;
        Ok(v)
    }

    /// Load an existing vault in the locked state.
    pub fn load(path: &Path) -> Result<Self> {
        if !Self::exists(path) {
            return Err(Error::NotFound);
        }
        let bytes = fs::read(path)?;
        let file: VaultFile = serde_json::from_slice(&bytes)?;
        if file.format != VAULT_FORMAT {
            return Err(Error::Format(format!("not a PulseTerm vault: {}", file.format)));
        }
        if file.version != VAULT_VERSION {
            return Err(Error::Format(format!("unsupported vault version {}", file.version)));
        }
        file.kdf.validate()?;
        Ok(Vault { path: path.to_owned(), file, dek: None })
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn is_unlocked(&self) -> bool {
        self.dek.is_some()
    }

    pub fn unlock(&mut self, master: &str) -> Result<()> {
        let kek = self.file.kdf.derive(master.as_bytes())?;
        let dek_bytes = crypto::open(&kek, &self.file.wrapped_dek, &kek_aad())?;
        let dek = to_key(&dek_bytes)?;
        self.verify_dek(&dek)?;
        self.dek = Some(dek);
        Ok(())
    }

    /// Unlock with a raw DEK (e.g. retrieved from the OS keychain).
    pub fn unlock_with_dek(&mut self, dek: &[u8]) -> Result<()> {
        let dek = to_key(dek)?;
        self.verify_dek(&dek)?;
        self.dek = Some(dek);
        Ok(())
    }

    /// Export the DEK so it can be stored in the OS keychain.
    pub fn export_dek(&self) -> Result<Zeroizing<Vec<u8>>> {
        let dek = self.dek.as_ref().ok_or(Error::Locked)?;
        Ok(Zeroizing::new(dek.to_vec()))
    }

    /// Drop (and zeroize) the data key.
    pub fn lock(&mut self) {
        self.dek = None;
    }

    pub fn change_password(&mut self, old: &str, new: &str, kdf: KdfParams) -> Result<()> {
        validate_master(new)?;
        let old_kek = self.file.kdf.derive(old.as_bytes())?;
        let dek_bytes = crypto::open(&old_kek, &self.file.wrapped_dek, &kek_aad())?;
        let dek = to_key(&dek_bytes)?;
        let new_kek = kdf.derive(new.as_bytes())?;
        self.file.wrapped_dek = crypto::seal(&new_kek, dek.as_ref(), &kek_aad())?;
        self.file.kdf = kdf;
        self.dek = Some(dek);
        self.save()
    }

    pub fn put<T: Serialize>(&mut self, id: &str, kind: &str, value: &T) -> Result<()> {
        self.put_raw(id, kind, &Zeroizing::new(serde_json::to_vec(value)?))?;
        self.save()
    }

    /// Insert many records with a single disk write.
    pub fn put_many<T: Serialize>(&mut self, items: &[(String, String, T)]) -> Result<()> {
        for (id, kind, v) in items {
            self.put_raw(id, kind, &Zeroizing::new(serde_json::to_vec(v)?))?;
        }
        self.save()
    }

    fn put_raw(&mut self, id: &str, kind: &str, plaintext: &[u8]) -> Result<()> {
        if id == CHECK_ID {
            return Err(Error::Validation("reserved record id".into()));
        }
        let dek = self.dek.as_ref().ok_or(Error::Locked)?;
        let sealed = crypto::seal(dek, plaintext, &record_aad(id, kind))?;
        self.file.records.insert(id.to_owned(), VaultRecord { kind: kind.to_owned(), sealed });
        Ok(())
    }

    pub fn get<T: DeserializeOwned>(&self, id: &str) -> Result<Option<T>> {
        let dek = self.dek.as_ref().ok_or(Error::Locked)?;
        let Some(rec) = self.file.records.get(id) else { return Ok(None) };
        let pt = crypto::open(dek, &rec.sealed, &record_aad(id, &rec.kind))?;
        Ok(Some(serde_json::from_slice(&pt)?))
    }

    pub fn delete(&mut self, id: &str) -> Result<bool> {
        if self.dek.is_none() {
            return Err(Error::Locked);
        }
        let removed = self.file.records.remove(id).is_some();
        if removed {
            self.save()?;
        }
        Ok(removed)
    }

    /// Delete every record of `kind` except `keep` and insert `items`, in one write.
    pub fn replace_kind<T: Serialize>(&mut self, kind: &str, items: &[(String, T)]) -> Result<()> {
        if self.dek.is_none() {
            return Err(Error::Locked);
        }
        self.file.records.retain(|id, r| r.kind != kind || id == CHECK_ID);
        for (id, v) in items {
            self.put_raw(id, kind, &Zeroizing::new(serde_json::to_vec(v)?))?;
        }
        self.save()
    }

    pub fn ids_of_kind(&self, kind: &str) -> Vec<String> {
        self.file
            .records
            .iter()
            .filter(|(id, r)| r.kind == kind && id.as_str() != CHECK_ID)
            .map(|(id, _)| id.clone())
            .collect()
    }

    fn write_check(&mut self) -> Result<()> {
        let dek = self.dek.as_ref().ok_or(Error::Locked)?;
        let sealed = crypto::seal(dek, CHECK_PLAINTEXT, &record_aad(CHECK_ID, "check"))?;
        self.file.records.insert(CHECK_ID.into(), VaultRecord { kind: "check".into(), sealed });
        Ok(())
    }

    fn verify_dek(&self, dek: &[u8; KEY_LEN]) -> Result<()> {
        let rec = self.file.records.get(CHECK_ID).ok_or_else(|| Error::Format("missing check record".into()))?;
        let pt = crypto::open(dek, &rec.sealed, &record_aad(CHECK_ID, "check"))?;
        if !crypto::ct_eq(&pt, CHECK_PLAINTEXT) {
            return Err(Error::InvalidPassword);
        }
        Ok(())
    }

    /// Atomic write: serialize to `<path>.tmp`, fsync, then rename over the target.
    fn save(&self) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(&self.file)?;
        atomic_write(&self.path, &bytes)
    }
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<()> {
    use std::io::Write;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("tmp");
    {
        let mut opts = fs::OpenOptions::new();
        opts.write(true).create(true).truncate(true);
        // Owner-only (0600) on Linux/macOS: other local users cannot even read the ciphertext.
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut f = opts.open(&tmp)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            f.set_permissions(fs::Permissions::from_mode(0o600))?; // also when the tmp file pre-existed
        }
        f.write_all(bytes)?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path)?;
    Ok(())
}

fn to_key(bytes: &[u8]) -> Result<SecretKey> {
    if bytes.len() != KEY_LEN {
        return Err(Error::InvalidPassword);
    }
    let mut k = Zeroizing::new([0u8; KEY_LEN]);
    k.copy_from_slice(bytes);
    Ok(k)
}

pub fn validate_master(master: &str) -> Result<()> {
    if master.chars().count() < 8 {
        return Err(Error::Validation("master password must be at least 8 characters".into()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn tmp() -> (tempfile::TempDir, PathBuf) {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.json");
        (d, p)
    }

    #[test]
    fn create_put_lock_unlock_get() {
        let (_d, p) = tmp();
        let mut v = Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        v.put("cred:1", "credential", &json!({"password": "S3cr3t!"})).unwrap();
        v.lock();
        assert!(matches!(v.get::<serde_json::Value>("cred:1"), Err(Error::Locked)));

        let mut v2 = Vault::load(&p).unwrap();
        assert!(!v2.is_unlocked());
        v2.unlock("correct horse").unwrap();
        let got: serde_json::Value = v2.get("cred:1").unwrap().unwrap();
        assert_eq!(got["password"], "S3cr3t!");
    }

    #[test]
    fn no_plaintext_on_disk() {
        let (_d, p) = tmp();
        let mut v = Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        v.put("workspace", "workspace", &json!({"host": "10.20.30.40", "pw": "VerySecretValue"})).unwrap();
        let raw = std::fs::read_to_string(&p).unwrap();
        assert!(!raw.contains("10.20.30.40"));
        assert!(!raw.contains("VerySecretValue"));
        assert!(!raw.contains("correct horse"));
    }

    #[test]
    fn wrong_password_rejected() {
        let (_d, p) = tmp();
        Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        let mut v = Vault::load(&p).unwrap();
        assert!(matches!(v.unlock("wrong horse"), Err(Error::InvalidPassword)));
        assert!(!v.is_unlocked());
    }

    #[test]
    fn short_master_rejected() {
        let (_d, p) = tmp();
        assert!(matches!(Vault::create(&p, "short", KdfParams::fast_for_tests()), Err(Error::Validation(_))));
    }

    #[test]
    fn create_twice_fails() {
        let (_d, p) = tmp();
        Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        assert!(matches!(Vault::create(&p, "correct horse", KdfParams::fast_for_tests()), Err(Error::AlreadyExists)));
    }

    #[test]
    fn swapped_records_detected() {
        let (_d, p) = tmp();
        let mut v = Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        v.put("a", "credential", &"alpha").unwrap();
        v.put("b", "credential", &"beta").unwrap();
        // Attacker swaps ciphertexts between records on disk.
        let a = v.file.records["a"].clone();
        let b = v.file.records["b"].clone();
        v.file.records.insert("a".into(), b);
        v.file.records.insert("b".into(), a);
        assert!(v.get::<String>("a").is_err());
        assert!(v.get::<String>("b").is_err());
    }

    #[test]
    fn tampered_file_detected() {
        let (_d, p) = tmp();
        let mut v = Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        v.put("x", "k", &"value").unwrap();
        drop(v);
        let mut f: VaultFile = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
        f.records.get_mut("x").unwrap().sealed.ct[0] ^= 0xFF;
        std::fs::write(&p, serde_json::to_vec(&f).unwrap()).unwrap();
        let mut v = Vault::load(&p).unwrap();
        v.unlock("correct horse").unwrap();
        assert!(v.get::<String>("x").is_err());
    }

    #[test]
    fn downgraded_kdf_rejected_on_load() {
        let (_d, p) = tmp();
        Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        let mut f: VaultFile = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
        f.kdf.m_cost_kib = 16;
        std::fs::write(&p, serde_json::to_vec(&f).unwrap()).unwrap();
        assert!(matches!(Vault::load(&p), Err(Error::KdfParams(_))));
    }

    #[test]
    fn change_password_keeps_data() {
        let (_d, p) = tmp();
        let mut v = Vault::create(&p, "old password", KdfParams::fast_for_tests()).unwrap();
        v.put("r", "k", &42u32).unwrap();
        assert!(v.change_password("not the old", "new password", KdfParams::fast_for_tests()).is_err());
        v.change_password("old password", "new password", KdfParams::fast_for_tests()).unwrap();
        let mut v2 = Vault::load(&p).unwrap();
        assert!(v2.unlock("old password").is_err());
        v2.unlock("new password").unwrap();
        assert_eq!(v2.get::<u32>("r").unwrap(), Some(42));
    }

    #[test]
    fn keychain_dek_unlock() {
        let (_d, p) = tmp();
        let v = Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        let dek = v.export_dek().unwrap();
        let mut v2 = Vault::load(&p).unwrap();
        v2.unlock_with_dek(&dek).unwrap();
        assert!(v2.is_unlocked());
        let mut v3 = Vault::load(&p).unwrap();
        assert!(v3.unlock_with_dek(&[7u8; 32]).is_err());
        assert!(v3.unlock_with_dek(&[7u8; 5]).is_err());
    }

    #[test]
    fn delete_and_kinds() {
        let (_d, p) = tmp();
        let mut v = Vault::create(&p, "correct horse", KdfParams::fast_for_tests()).unwrap();
        v.put("c1", "credential", &1).unwrap();
        v.put("c2", "credential", &2).unwrap();
        v.put("w", "workspace", &3).unwrap();
        let mut ids = v.ids_of_kind("credential");
        ids.sort();
        assert_eq!(ids, vec!["c1", "c2"]);
        assert!(v.delete("c1").unwrap());
        assert!(!v.delete("c1").unwrap());
        v.replace_kind("credential", &[("c9".to_string(), 9)]).unwrap();
        assert_eq!(v.ids_of_kind("credential"), vec!["c9"]);
        assert_eq!(v.get::<i32>("w").unwrap(), Some(3));
        assert!(v.put("__check__", "x", &1).is_err());
    }
}
