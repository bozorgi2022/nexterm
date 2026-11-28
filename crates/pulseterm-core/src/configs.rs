//! Versioned device configuration backups, stored encrypted inside the vault
//! (configs contain secrets/hashes, so they never touch disk in plaintext).

use crate::diff;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigMeta {
    pub id: String,
    pub session_id: String,
    pub taken_at: u64,
    pub command: String,
    /// Fingerprint of the *normalized* text (volatile lines removed).
    pub hash: String,
    pub lines: usize,
    pub bytes: usize,
    /// Change size versus the previous version of the same device.
    pub added: usize,
    pub removed: usize,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigVersion {
    pub meta: ConfigMeta,
    pub text: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConfigIndex {
    pub entries: Vec<ConfigMeta>,
}

impl ConfigIndex {
    /// Versions of one device, newest first.
    pub fn for_session(&self, session_id: &str) -> Vec<&ConfigMeta> {
        let mut v: Vec<&ConfigMeta> = self.entries.iter().filter(|e| e.session_id == session_id).collect();
        v.sort_by(|a, b| b.taken_at.cmp(&a.taken_at).then_with(|| b.id.cmp(&a.id)));
        v
    }
}

fn volatile() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| {
        Regex::new(
            r"(?ix)^(
                !\s*Last\ configuration\ change\ at.* |
                !\s*NVRAM\ config\ last\ updated.* |
                !\s*No\ configuration\ change\ since.* |
                Current\ configuration\s*:.* |
                Building\ configuration.* |
                !\s*Time:.* |
                !\s*Running\ configuration\ last\ done\ at.* |
                ntp\ clock-period\ .* |
                \#\s*\w{3}/\d{2}/\d{4}\ \d{2}:\d{2}:\d{2}\ by\ RouterOS.* |
                \#\s*\d{4}-\d{2}-\d{2}\ \d{2}:\d{2}:\d{2}\ by\ RouterOS.* |
                \#\s*software\ id\ =.*
            )$",
        )
        .unwrap()
    })
}

/// Drop lines that change on every capture (timestamps, byte counts, clock drift).
pub fn normalize(text: &str) -> String {
    let mut lines: Vec<&str> = text.lines().map(|l| l.trim_end()).filter(|l| !volatile().is_match(l.trim_start())).collect();
    while lines.last().is_some_and(|l| l.is_empty()) {
        lines.pop();
    }
    while lines.first().is_some_and(|l| l.is_empty()) {
        lines.remove(0);
    }
    lines.join("\n")
}

/// FNV-1a 64-bit fingerprint (change detection only; the data itself is AES-GCM protected).
pub fn fingerprint(text: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in normalize(text).bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

pub fn diff_versions(old: &str, new: &str) -> Vec<diff::DiffLine> {
    diff::diff_text(&normalize(old), &normalize(new))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn volatile_lines_do_not_count_as_changes() {
        let a = "Building configuration...\n\nCurrent configuration : 4521 bytes\n!\n! Last configuration change at 10:00:01 UTC Mon Nov 2 2026 by admin\nhostname sw1\nntp clock-period 36028797018963968\nend\n";
        let b = "Building configuration...\n\nCurrent configuration : 4533 bytes\n!\n! Last configuration change at 11:30:00 UTC Tue Nov 3 2026 by admin\nhostname sw1\nntp clock-period 36028797018963999\nend   \n\n";
        assert_eq!(fingerprint(a), fingerprint(b));
        assert_eq!(normalize(a), "!\nhostname sw1\nend");
        let c = b.replace("hostname sw1", "hostname sw2");
        assert_ne!(fingerprint(a), fingerprint(&c));
        let d = diff::stats(&diff_versions(a, &c));
        assert_eq!((d.added, d.removed), (1, 1));
    }

    #[test]
    fn mikrotik_export_header_ignored() {
        let a = "# nov/02/2026 10:00:00 by RouterOS 7.16\n# software id = ABCD-1234\n/ip address\nadd address=10.0.0.1/24 interface=ether1";
        let b = "# 2026-11-03 09:00:00 by RouterOS 7.16\n# software id = ABCD-1234\n/ip address\nadd address=10.0.0.1/24 interface=ether1";
        assert_eq!(fingerprint(a), fingerprint(b));
    }

    #[test]
    fn index_ordering() {
        let m = |id: &str, s: &str, t: u64| ConfigMeta {
            id: id.into(),
            session_id: s.into(),
            taken_at: t,
            command: String::new(),
            hash: String::new(),
            lines: 0,
            bytes: 0,
            added: 0,
            removed: 0,
        };
        let idx = ConfigIndex { entries: vec![m("1", "a", 10), m("2", "b", 20), m("3", "a", 30)] };
        assert_eq!(idx.for_session("a").iter().map(|e| e.id.as_str()).collect::<Vec<_>>(), vec!["3", "1"]);
    }
}
