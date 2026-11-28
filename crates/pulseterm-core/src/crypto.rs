//! Cryptographic primitives: Argon2id key derivation and AES-256-GCM sealing.
//!
//! * Every [`seal`] call draws a fresh 96-bit nonce from the OS CSPRNG.
//! * Every sealed payload is bound to caller-supplied associated data (AAD).
//! * Key material lives in [`Zeroizing`] buffers and is wiped on drop.

use crate::{Error, Result};
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

pub const KEY_LEN: usize = 32;
pub const NONCE_LEN: usize = 12;
pub const SALT_LEN: usize = 16;

/// Lower bounds enforced when *loading* parameters from disk / a backup file,
/// so a malicious file cannot silently downgrade the KDF.
pub const MIN_M_COST_KIB: u32 = 8 * 1024;
pub const MIN_T_COST: u32 = 1;
/// Upper bounds protect against a malicious file causing a memory/CPU DoS.
pub const MAX_M_COST_KIB: u32 = 2 * 1024 * 1024; // 2 GiB
pub const MAX_T_COST: u32 = 64;
pub const MAX_P_COST: u32 = 64;

pub type SecretKey = Zeroizing<[u8; KEY_LEN]>;

/// Fill `buf` with cryptographically secure random bytes.
pub fn fill_random(buf: &mut [u8]) -> Result<()> {
    getrandom::getrandom(buf).map_err(|e| Error::Crypto(format!("CSPRNG failure: {e}")))
}

pub fn random_key() -> Result<SecretKey> {
    let mut k = Zeroizing::new([0u8; KEY_LEN]);
    fill_random(k.as_mut())?;
    Ok(k)
}

/// Argon2id parameters, stored alongside the ciphertext they protect.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct KdfParams {
    pub alg: String,
    pub version: u32,
    pub m_cost_kib: u32,
    pub t_cost: u32,
    pub p_cost: u32,
    #[serde(with = "b64")]
    pub salt: Vec<u8>,
}

impl KdfParams {
    /// Production defaults: 64 MiB, 3 passes, 4 lanes (above OWASP 2024 minimums).
    pub fn recommended() -> Result<Self> {
        Self::with_cost(64 * 1024, 3, 4)
    }

    /// Custom cost with a fresh random salt (tests use the minimum cost).
    pub fn with_cost(m_cost_kib: u32, t_cost: u32, p_cost: u32) -> Result<Self> {
        let mut salt = vec![0u8; SALT_LEN];
        fill_random(&mut salt)?;
        let p = KdfParams {
            alg: "argon2id".into(),
            version: 0x13,
            m_cost_kib,
            t_cost,
            p_cost,
            salt,
        };
        p.validate()?;
        Ok(p)
    }

    /// Cheapest parameters still accepted by [`validate`]; for unit tests only.
    pub fn fast_for_tests() -> Self {
        Self::with_cost(MIN_M_COST_KIB, 1, 1).expect("valid params")
    }

    pub fn validate(&self) -> Result<()> {
        if self.alg != "argon2id" {
            return Err(Error::KdfParams(format!("unsupported algorithm {}", self.alg)));
        }
        if self.version != 0x13 {
            return Err(Error::KdfParams(format!("unsupported version {}", self.version)));
        }
        if self.salt.len() < SALT_LEN {
            return Err(Error::KdfParams("salt too short".into()));
        }
        if !(MIN_M_COST_KIB..=MAX_M_COST_KIB).contains(&self.m_cost_kib) {
            return Err(Error::KdfParams(format!("memory cost {} KiB out of range", self.m_cost_kib)));
        }
        if !(MIN_T_COST..=MAX_T_COST).contains(&self.t_cost) {
            return Err(Error::KdfParams(format!("time cost {} out of range", self.t_cost)));
        }
        if !(1..=MAX_P_COST).contains(&self.p_cost) {
            return Err(Error::KdfParams(format!("parallelism {} out of range", self.p_cost)));
        }
        if self.m_cost_kib < 8 * self.p_cost {
            return Err(Error::KdfParams("memory cost too low for parallelism".into()));
        }
        Ok(())
    }

    /// Derive a 256-bit key from `password`.
    pub fn derive(&self, password: &[u8]) -> Result<SecretKey> {
        self.validate()?;
        let params = Params::new(self.m_cost_kib, self.t_cost, self.p_cost, Some(KEY_LEN))
            .map_err(|e| Error::KdfParams(e.to_string()))?;
        let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
        let mut out = Zeroizing::new([0u8; KEY_LEN]);
        argon
            .hash_password_into(password, &self.salt, out.as_mut())
            .map_err(|e| Error::Crypto(e.to_string()))?;
        Ok(out)
    }
}

/// An AES-256-GCM ciphertext together with its unique nonce.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SealedBox {
    #[serde(with = "b64")]
    pub nonce: Vec<u8>,
    #[serde(with = "b64")]
    pub ct: Vec<u8>,
}

pub fn seal(key: &[u8; KEY_LEN], plaintext: &[u8], aad: &[u8]) -> Result<SealedBox> {
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));
    let mut nonce = vec![0u8; NONCE_LEN];
    fill_random(&mut nonce)?;
    let ct = cipher
        .encrypt(Nonce::from_slice(&nonce), Payload { msg: plaintext, aad })
        .map_err(|_| Error::Crypto("encryption failed".into()))?;
    Ok(SealedBox { nonce, ct })
}

/// Decrypt and authenticate. Any tampering (ciphertext, nonce, AAD) or a wrong
/// key yields [`Error::InvalidPassword`] without further detail.
pub fn open(key: &[u8; KEY_LEN], sealed: &SealedBox, aad: &[u8]) -> Result<Zeroizing<Vec<u8>>> {
    if sealed.nonce.len() != NONCE_LEN {
        return Err(Error::Format("bad nonce length".into()));
    }
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));
    cipher
        .decrypt(Nonce::from_slice(&sealed.nonce), Payload { msg: &sealed.ct, aad })
        .map(Zeroizing::new)
        .map_err(|_| Error::InvalidPassword)
}

/// Constant-time byte comparison.
pub fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

pub mod b64 {
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine;
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(v: &[u8], s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&STANDARD.encode(v))
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<u8>, D::Error> {
        let s = String::deserialize(d)?;
        STANDARD.decode(s.as_bytes()).map_err(serde::de::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seal_open_roundtrip() {
        let key = random_key().unwrap();
        let sb = seal(&key, b"top secret", b"aad").unwrap();
        assert_eq!(sb.nonce.len(), NONCE_LEN);
        assert_ne!(&sb.ct[..], b"top secret");
        let pt = open(&key, &sb, b"aad").unwrap();
        assert_eq!(&pt[..], b"top secret");
    }

    #[test]
    fn nonces_are_unique() {
        let key = random_key().unwrap();
        let a = seal(&key, b"x", b"").unwrap();
        let b = seal(&key, b"x", b"").unwrap();
        assert_ne!(a.nonce, b.nonce);
        assert_ne!(a.ct, b.ct);
    }

    #[test]
    fn wrong_key_fails() {
        let k1 = random_key().unwrap();
        let k2 = random_key().unwrap();
        let sb = seal(&k1, b"data", b"").unwrap();
        assert!(matches!(open(&k2, &sb, b""), Err(Error::InvalidPassword)));
    }

    #[test]
    fn wrong_aad_fails() {
        let k = random_key().unwrap();
        let sb = seal(&k, b"data", b"record-1").unwrap();
        assert!(matches!(open(&k, &sb, b"record-2"), Err(Error::InvalidPassword)));
    }

    #[test]
    fn tampered_ciphertext_fails() {
        let k = random_key().unwrap();
        let mut sb = seal(&k, b"data", b"").unwrap();
        sb.ct[0] ^= 0x01;
        assert!(open(&k, &sb, b"").is_err());
        let mut sb2 = seal(&k, b"data", b"").unwrap();
        sb2.nonce[0] ^= 0x01;
        assert!(open(&k, &sb2, b"").is_err());
    }

    #[test]
    fn kdf_is_deterministic_per_salt() {
        let p = KdfParams::fast_for_tests();
        let a = p.derive(b"master").unwrap();
        let b = p.derive(b"master").unwrap();
        let c = p.derive(b"master2").unwrap();
        assert_eq!(*a, *b);
        assert_ne!(*a, *c);
        let p2 = KdfParams::fast_for_tests();
        assert_ne!(p.salt, p2.salt, "salts must be random");
        assert_ne!(*a, *p2.derive(b"master").unwrap());
    }

    #[test]
    fn kdf_rejects_weak_or_absurd_params() {
        let mut p = KdfParams::fast_for_tests();
        p.m_cost_kib = 1024;
        assert!(p.validate().is_err());
        let mut p = KdfParams::fast_for_tests();
        p.alg = "argon2i".into();
        assert!(p.validate().is_err());
        let mut p = KdfParams::fast_for_tests();
        p.t_cost = 10_000;
        assert!(p.validate().is_err());
        let mut p = KdfParams::fast_for_tests();
        p.salt = vec![0; 4];
        assert!(p.validate().is_err());
        assert!(KdfParams::recommended().unwrap().validate().is_ok());
    }

    #[test]
    fn ct_eq_works() {
        assert!(ct_eq(b"abc", b"abc"));
        assert!(!ct_eq(b"abc", b"abd"));
        assert!(!ct_eq(b"abc", b"ab"));
    }
}
