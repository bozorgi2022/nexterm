//! Trust-On-First-Use host key store (kept inside the encrypted vault).

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnownHost {
    pub host: String,
    pub port: u16,
    pub algorithm: String,
    /// `SHA256:<base64>` as printed by OpenSSH.
    pub fingerprint: String,
    pub added_at: u64,
    #[serde(default)]
    pub last_seen: u64,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct KnownHosts {
    pub entries: Vec<KnownHost>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum HostKeyStatus {
    Trusted,
    Unknown,
    /// The host presented a *different* key than recorded — possible MITM.
    #[serde(rename_all = "camelCase")]
    Changed { old_algorithm: String, old_fingerprint: String },
}

/// OpenSSH key-type title for randomart, e.g. `ED25519 256`, `RSA 3072`, `ECDSA 256`.
pub fn randomart_title(algorithm: &str, bits: Option<u32>) -> String {
    let a = algorithm.to_ascii_lowercase();
    let (name, default_bits) = if a.contains("ed25519") {
        ("ED25519", Some(256))
    } else if a.contains("nistp256") {
        ("ECDSA", Some(256))
    } else if a.contains("nistp384") {
        ("ECDSA", Some(384))
    } else if a.contains("nistp521") {
        ("ECDSA", Some(521))
    } else if a.contains("rsa") {
        ("RSA", None)
    } else if a.contains("dss") {
        ("DSA", Some(1024))
    } else {
        ("KEY", None)
    };
    match bits.or(default_bits) {
        Some(b) => format!("{name} {b}"),
        None => name.to_string(),
    }
}

/// OpenSSH "drunken bishop" randomart for a `SHA256:<base64>` fingerprint
/// (identical to `ssh-keygen -lv`). Returns `None` for an unparsable fingerprint.
pub fn randomart(fingerprint: &str, title: &str) -> Option<String> {
    use base64::engine::general_purpose::STANDARD_NO_PAD;
    use base64::Engine;
    const W: usize = 17;
    const H: usize = 9;
    const SYMBOLS: &[u8] = b" .o+=*BOX@%&#/^SE";
    let digest = STANDARD_NO_PAD.decode(fingerprint.strip_prefix("SHA256:")?.trim_end_matches('=')).ok()?;
    let len = SYMBOLS.len() - 1; // 16
    let mut field = [[0usize; H]; W];
    let (mut x, mut y) = (W / 2, H / 2);
    for byte in digest {
        let mut input = byte;
        for _ in 0..4 {
            x = if input & 1 != 0 { (x + 1).min(W - 1) } else { x.saturating_sub(1) };
            y = if input & 2 != 0 { (y + 1).min(H - 1) } else { y.saturating_sub(1) };
            if field[x][y] < len - 2 {
                field[x][y] += 1;
            }
            input >>= 2;
        }
    }
    field[W / 2][H / 2] = len - 1; // S
    field[x][y] = len; // E

    let frame = |label: &str| {
        let label: String = label.chars().take(W).collect();
        let pad = W - label.chars().count();
        format!("+{}{}{}+", "-".repeat(pad / 2), label, "-".repeat(pad - pad / 2))
    };
    let mut out = frame(&format!("[{}]", title.chars().take(W - 2).collect::<String>()));
    for row in 0..H {
        out.push_str("\n|");
        for col in field.iter() {
            out.push(SYMBOLS[col[row]] as char);
        }
        out.push('|');
    }
    out.push('\n');
    out.push_str(&frame("[SHA256]"));
    Some(out)
}

fn norm(host: &str) -> String {
    host.trim().trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase()
}

impl KnownHosts {
    pub fn check(&self, host: &str, port: u16, algorithm: &str, fingerprint: &str) -> HostKeyStatus {
        let h = norm(host);
        let mut same_host = self.entries.iter().filter(|e| norm(&e.host) == h && e.port == port).peekable();
        if same_host.peek().is_none() {
            return HostKeyStatus::Unknown;
        }
        let entries: Vec<&KnownHost> = same_host.collect();
        if entries.iter().any(|e| e.fingerprint == fingerprint) {
            return HostKeyStatus::Trusted;
        }
        // A key of the same algorithm with a different fingerprint is a key change.
        // A brand-new algorithm for a known host is treated as a change too (stricter than
        // OpenSSH, which would also warn), because downgrade attacks often swap key types.
        let old = entries.iter().find(|e| e.algorithm == algorithm).unwrap_or(&entries[0]);
        HostKeyStatus::Changed { old_algorithm: old.algorithm.clone(), old_fingerprint: old.fingerprint.clone() }
    }

    /// Record (or replace) the trusted key for `host:port`.
    pub fn trust(&mut self, host: &str, port: u16, algorithm: &str, fingerprint: &str, now: u64) {
        let h = norm(host);
        self.entries.retain(|e| !(norm(&e.host) == h && e.port == port));
        self.entries.push(KnownHost {
            host: h,
            port,
            algorithm: algorithm.to_owned(),
            fingerprint: fingerprint.to_owned(),
            added_at: now,
            last_seen: now,
        });
    }

    pub fn touch(&mut self, host: &str, port: u16, now: u64) {
        let h = norm(host);
        for e in self.entries.iter_mut().filter(|e| norm(&e.host) == h && e.port == port) {
            e.last_seen = now;
        }
    }

    pub fn remove(&mut self, host: &str, port: u16) -> bool {
        let h = norm(host);
        let before = self.entries.len();
        self.entries.retain(|e| !(norm(&e.host) == h && e.port == port));
        before != self.entries.len()
    }

    pub fn merge(&mut self, other: &KnownHosts) {
        for e in &other.entries {
            if self.check(&e.host, e.port, &e.algorithm, &e.fingerprint) == HostKeyStatus::Unknown {
                self.entries.push(e.clone());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tofu_flow() {
        let mut kh = KnownHosts::default();
        assert_eq!(kh.check("10.0.0.1", 22, "ssh-ed25519", "SHA256:aaa"), HostKeyStatus::Unknown);
        kh.trust("10.0.0.1", 22, "ssh-ed25519", "SHA256:aaa", 1);
        assert_eq!(kh.check("10.0.0.1", 22, "ssh-ed25519", "SHA256:aaa"), HostKeyStatus::Trusted);
        assert_eq!(kh.check("10.0.0.1", 2222, "ssh-ed25519", "SHA256:aaa"), HostKeyStatus::Unknown);
        assert_eq!(
            kh.check("10.0.0.1", 22, "ssh-ed25519", "SHA256:evil"),
            HostKeyStatus::Changed { old_algorithm: "ssh-ed25519".into(), old_fingerprint: "SHA256:aaa".into() }
        );
        // A different algorithm for a known host is also flagged.
        assert!(matches!(kh.check("10.0.0.1", 22, "ssh-rsa", "SHA256:bbb"), HostKeyStatus::Changed { .. }));
    }

    #[test]
    fn host_normalization_and_replace() {
        let mut kh = KnownHosts::default();
        kh.trust("Server.Example.COM", 22, "ssh-rsa", "SHA256:1", 1);
        assert_eq!(kh.check("server.example.com", 22, "ssh-rsa", "SHA256:1"), HostKeyStatus::Trusted);
        kh.trust("[server.example.com]", 22, "ssh-ed25519", "SHA256:2", 2);
        assert_eq!(kh.entries.len(), 1);
        assert!(kh.remove("SERVER.example.com", 22));
        assert!(kh.entries.is_empty());
    }

    /// Reference output captured from OpenSSH `ssh-keygen -lv` (Windows OpenSSH).
    #[test]
    fn randomart_matches_openssh() {
        let ed = randomart("SHA256:eC/c/BnvjWW7Fy8pVF3Ar71WpOdcl74E4vRciognDVg", &randomart_title("ssh-ed25519", None)).unwrap();
        assert_eq!(
            ed,
            "+--[ED25519 256]--+\n\
             |             ... |\n\
             |              . .|\n\
             |       E       o.|\n\
             |      o.      . +|\n\
             |     ...S  o o *.|\n\
             |       o+++ * *o*|\n\
             |       oo+++.+.*X|\n\
             |        o. ..++O*|\n\
             |            oo===|\n\
             +----[SHA256]-----+"
        );
        let rsa = randomart("SHA256:nun7u2fL5ve71iRaK0/uyuaXnjZQMm5e61mgiUxhd5I", &randomart_title("rsa-sha2-512", Some(3072))).unwrap();
        assert_eq!(
            rsa,
            "+---[RSA 3072]----+\n\
             |                 |\n\
             |             .   |\n\
             |          o E .  |\n\
             |         . ooo.  |\n\
             |        S .. +.  |\n\
             |       . = .+o+..|\n\
             |        + ooo=.*o|\n\
             |       .   oOoO=.|\n\
             |        oo+XB%X=+|\n\
             +----[SHA256]-----+"
        );
        assert!(randomart("MD5:aa:bb", "x").is_none());
        assert_eq!(randomart_title("ecdsa-sha2-nistp384", None), "ECDSA 384");
    }

    #[test]
    fn serde_status() {
        let s = serde_json::to_string(&HostKeyStatus::Changed {
            old_algorithm: "a".into(),
            old_fingerprint: "b".into(),
        })
        .unwrap();
        assert_eq!(s, r#"{"status":"changed","oldAlgorithm":"a","oldFingerprint":"b"}"#);
    }
}
