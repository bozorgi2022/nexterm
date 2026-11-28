//! Shell / CLI prompt detection shared by auto-login, auto-enable and capture.

use regex::Regex;
use std::sync::OnceLock;

fn prompt_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    // `switch#`, `switch>`, `sw(config-if)#`, `[admin@MikroTik] >`, `user@host:~$`, `root@srv:/etc#`
    R.get_or_init(|| Regex::new(r"^[A-Za-z0-9_\-\.\(\)\[\]@:~/ ]{1,100}[#>$%]$").unwrap())
}

fn pager_re() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"(?i)(--\s?more\s?--|<--- more --->|press any key to continue|\(more\)|-- more, next page)\s*$").unwrap())
}

/// Last non-empty line of `buf` (after the final CR/LF), trimmed at the end.
pub fn last_line(buf: &str) -> &str {
    buf.rsplit(['\n', '\r']).find(|l| !l.trim().is_empty()).unwrap_or("").trim_end()
}

/// Does `line` look like a CLI prompt?
pub fn is_prompt(line: &str) -> bool {
    let l = line.trim();
    !l.is_empty() && l.len() <= 120 && prompt_re().is_match(l)
}

/// Prompt in unprivileged (user EXEC) mode, e.g. `switch>`. MikroTik's `] >` is excluded.
pub fn is_user_prompt(line: &str) -> bool {
    let l = line.trim();
    is_prompt(l) && l.ends_with('>') && !l.ends_with("] >") && !l.ends_with("]>")
}

pub fn is_privileged_prompt(line: &str) -> bool {
    let l = line.trim();
    is_prompt(l) && l.ends_with('#')
}

/// Host part of a prompt, used to recognize the same device after a mode change:
/// `sw1(config)#` → `sw1`, `sw1>` → `sw1`.
pub fn prompt_base(line: &str) -> String {
    let l = line.trim();
    let end = l.find(|c: char| matches!(c, '(' | '#' | '>' | '$' | '%')).unwrap_or(l.len());
    l[..end].trim().to_owned()
}

pub fn is_pager(buf: &str) -> bool {
    pager_re().is_match(last_line(buf))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prompts() {
        for p in ["SW-CORE-01#", "SW-CORE-01>", "sw1(config-if)#", "[admin@MikroTik] >", "deploy@web01:~$", "root@db:/etc#", "Switch>"] {
            assert!(is_prompt(p), "{p}");
        }
        for p in ["Interface   Status", "Password:", "", "Building configuration..."] {
            assert!(!is_prompt(p), "{p}");
        }
        assert!(is_user_prompt("SW1>") && !is_user_prompt("[admin@MikroTik] >") && !is_user_prompt("SW1#"));
        assert!(is_privileged_prompt("sw1(config)#"));
        assert_eq!(prompt_base("sw1(config-if)#"), "sw1");
        assert_eq!(prompt_base("SW1>"), "SW1");
        assert_eq!(last_line("a\r\nb\r\n\r\nSW1# "), "SW1#");
        assert!(is_pager("line\r\n --More-- "));
        assert!(!is_pager("more text"));
    }
}
