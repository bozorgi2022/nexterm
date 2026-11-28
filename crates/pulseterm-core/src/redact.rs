//! Password redaction for session transcripts, plus ANSI stripping.

use regex::Regex;
use std::sync::OnceLock;

pub const MASK: &str = "********";

struct Patterns {
    /// `password 7 xyz`, `secret 5 $1$..`, `key-string 7 ...`, `community public`, `pre-shared-key ...`
    keyword_value: Regex,
    /// `password=abc`, `PASSWORD: abc`, MikroTik `password="..."`.
    assignment: Regex,
    /// `crypto isakmp key MYKEY address ...` / `tacacs-server key 7 ...` / `radius-server key ...`
    cisco_key: Regex,
    ansi: Regex,
}

fn patterns() -> &'static Patterns {
    static P: OnceLock<Patterns> = OnceLock::new();
    P.get_or_init(|| Patterns {
        keyword_value: Regex::new(
            r"(?i)\b(password|passwd|secret|key-string|community|pre-shared-key|authentication-key|auth-key|md5|wpa-psk|wpa2-psk)(\s+(?:0|5|6|7|8|9|encrypted|cipher|plain-text|hidden)\b)?(\s+)(\S+)",
        )
        .expect("regex"),
        assignment: Regex::new(
            r#"(?i)\b(password|passwd|pwd|pass|secret|psk|wpa2?-pre-shared-key|api[_-]?key|token)(\s*[=:]\s*)("[^"]*"|'[^']*'|\S+)"#,
        )
        .expect("regex"),
        cisco_key: Regex::new(r"(?i)\b((?:isakmp|tacacs-server|radius-server|server-private\s+\S+)\s+key)(\s+\d)?(\s+)(\S+)")
            .expect("regex"),
        ansi: Regex::new(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]").expect("regex"),
    })
}

#[derive(Clone, Debug, Default)]
pub struct Redactor {
    known: Vec<String>,
}

impl Redactor {
    /// `known_secrets`: the actual passwords used by this session; any literal
    /// occurrence is masked. Very short values are ignored to avoid masking noise.
    pub fn new(known_secrets: impl IntoIterator<Item = String>) -> Self {
        let mut known: Vec<String> = known_secrets.into_iter().filter(|s| s.chars().count() >= 3).collect();
        known.sort_by_key(|s| std::cmp::Reverse(s.len()));
        known.dedup();
        Redactor { known }
    }

    pub fn redact(&self, line: &str) -> String {
        let p = patterns();
        let mut out = line.to_owned();
        for k in &self.known {
            if out.contains(k.as_str()) {
                out = out.replace(k.as_str(), MASK);
            }
        }
        out = p.cisco_key.replace_all(&out, |c: &regex::Captures| {
            format!("{}{}{}{MASK}", &c[1], c.get(2).map_or("", |m| m.as_str()), &c[3])
        })
        .into_owned();
        out = p
            .keyword_value
            .replace_all(&out, |c: &regex::Captures| {
                let value = &c[4];
                // "password:" prompts and "secret" followed by nothing meaningful.
                if value == MASK || value.ends_with(':') {
                    return c[0].to_owned();
                }
                format!("{}{}{}{MASK}", &c[1], c.get(2).map_or("", |m| m.as_str()), &c[3])
            })
            .into_owned();
        out = p
            .assignment
            .replace_all(&out, |c: &regex::Captures| {
                if c[3].is_empty() || &c[3] == MASK {
                    return c[0].to_owned();
                }
                format!("{}{}{MASK}", &c[1], &c[2])
            })
            .into_owned();
        out
    }
}

/// Remove ANSI/VT escape sequences and stray control characters (keeps `\t`/`\n`).
pub fn strip_ansi(s: &str) -> String {
    let no_esc = patterns().ansi.replace_all(s, "");
    let mut out = String::with_capacity(no_esc.len());
    for ch in no_esc.chars() {
        match ch {
            '\u{8}' => {
                out.pop();
            }
            '\t' | '\n' => out.push(ch),
            c if c.is_control() => {}
            c => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(s: &str) -> String {
        Redactor::default().redact(s)
    }

    #[test]
    fn cisco_lines() {
        assert_eq!(r("username admin privilege 15 secret 9 $9$abcdEF"), "username admin privilege 15 secret 9 ********");
        assert_eq!(r("enable secret 5 $1$mERr$hx5rVt7rPNoS4wqbXKX7m0"), "enable secret 5 ********");
        assert_eq!(r(" password 7 0822455D0A16"), " password 7 ********");
        assert_eq!(r("snmp-server community S3cret RO"), "snmp-server community ******** RO");
        assert_eq!(r(" key-string 7 1511021F0725"), " key-string 7 ********");
        assert_eq!(r("crypto isakmp key MyPSK address 1.2.3.4"), "crypto isakmp key ******** address 1.2.3.4");
        assert_eq!(r("tacacs-server key 7 0457"), "tacacs-server key 7 ********");
        assert_eq!(r("username netops password 0 Plain!Text"), "username netops password 0 ********");
    }

    #[test]
    fn nxos_and_mikrotik_and_linux() {
        assert_eq!(r("username admin password 5 $5$KJH role network-admin"), "username admin password 5 ******** role network-admin");
        assert_eq!(r("/user add name=ops password=hunter22 group=full"), "/user add name=ops password=******** group=full");
        assert_eq!(r(r#"set wpa2-pre-shared-key="my wifi key""#), "set wpa2-pre-shared-key=********");
        assert_eq!(r("DB_PASSWORD=abc123"), "DB_PASSWORD=abc123", "word boundary: DB_PASSWORD is not 'password'");
        assert_eq!(r("export PASSWORD=abc123"), "export PASSWORD=********");
    }

    #[test]
    fn prompts_are_not_mangled() {
        assert_eq!(r("Password:"), "Password:");
        assert_eq!(r("Password: "), "Password: ");
        assert_eq!(r("admin@sw1's password:"), "admin@sw1's password:");
        assert_eq!(r("show running-config | include secret"), "show running-config | include secret");
    }

    #[test]
    fn known_secrets_masked_anywhere() {
        let red = Redactor::new(vec!["Tr0ub4dor".to_string(), "ab".to_string()]);
        assert_eq!(red.redact("echo Tr0ub4dor > /tmp/x"), "echo ******** > /tmp/x");
        assert_eq!(red.redact("ab cd"), "ab cd", "too-short secrets ignored");
    }

    #[test]
    fn ansi_stripping() {
        assert_eq!(strip_ansi("\x1b[1;32mOK\x1b[0m done\r"), "OK done");
        assert_eq!(strip_ansi("\x1b]0;title\x07prompt$ "), "prompt$ ");
        assert_eq!(strip_ansi("abc\u{8}\u{8}x"), "ax");
        assert_eq!(strip_ansi("a\tb"), "a\tb");
    }
}
