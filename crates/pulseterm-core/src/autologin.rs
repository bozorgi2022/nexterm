//! In-shell login automation for PTY-interactive devices (Telnet, KT-NOS and
//! other industrial switches that accept SSH `none` auth then prompt in the shell).

use regex::Regex;
use std::sync::OnceLock;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    WaitingUser,
    WaitingPassword,
    Done,
    /// Gave up (e.g. repeated "Login incorrect"); the user takes over.
    Aborted,
}

pub struct AutoLogin {
    user: String,
    password: String,
    phase: Phase,
    buffer: String,
    user_sends: u8,
    password_sends: u8,
}

fn re_user() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"(?i)(user\s*name|username|login|user)\s*:\s*$").unwrap())
}
fn re_pass() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"(?i)pass(word|code)?\s*:\s*$").unwrap())
}
fn re_prompt() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    // Typical shell prompts: `switch#`, `switch>`, `[admin@MikroTik] >`, `user@host:~$`
    R.get_or_init(|| Regex::new(r"[\w\-\.\)\]@:~/]+\s?[#>$%]\s*$").unwrap())
}

impl AutoLogin {
    pub fn new(user: impl Into<String>, password: impl Into<String>) -> Self {
        let user = user.into();
        AutoLogin {
            phase: if user.is_empty() { Phase::WaitingPassword } else { Phase::WaitingUser },
            user,
            password: password.into(),
            buffer: String::new(),
            user_sends: 0,
            password_sends: 0,
        }
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    pub fn is_active(&self) -> bool {
        matches!(self.phase, Phase::WaitingUser | Phase::WaitingPassword)
    }

    /// Feed (ANSI-stripped) output. Returns text to send to the device, if any.
    pub fn feed(&mut self, output: &str) -> Option<String> {
        if !self.is_active() {
            return None;
        }
        self.buffer.push_str(output);
        if self.buffer.len() > 4096 {
            let cut = self.buffer.len() - 1024;
            let cut = (cut..self.buffer.len()).find(|i| self.buffer.is_char_boundary(*i)).unwrap_or(0);
            self.buffer.drain(..cut);
        }
        let last_line = self.buffer.rsplit(['\n', '\r']).find(|l| !l.trim().is_empty()).unwrap_or("").to_owned();
        let lower = self.buffer.to_ascii_lowercase();

        if self.password_sends > 0
            && (lower.contains("incorrect") || lower.contains("failed") || lower.contains("denied") || lower.contains("invalid"))
        {
            if self.password_sends >= 2 {
                self.phase = Phase::Aborted;
                return None;
            }
        }

        if re_pass().is_match(&last_line) {
            if self.password_sends >= 2 {
                self.phase = Phase::Aborted;
                return None;
            }
            self.password_sends += 1;
            self.buffer.clear();
            self.phase = Phase::WaitingPassword;
            return Some(format!("{}\r", self.password));
        }
        if re_user().is_match(&last_line) && !self.user.is_empty() {
            self.user_sends += 1;
            self.buffer.clear();
            self.phase = Phase::WaitingPassword;
            return Some(format!("{}\r", self.user));
        }
        let can_finish = self.password_sends > 0 || self.user_sends > 0 || self.user.is_empty();
        if can_finish && re_prompt().is_match(&last_line) {
            self.phase = Phase::Done;
            self.buffer.clear();
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cisco_style_login() {
        let mut a = AutoLogin::new("admin", "pw");
        assert_eq!(a.feed("\r\nUser Access Verification\r\n\r\nUsername: "), Some("admin\r".into()));
        assert_eq!(a.feed("admin\r\nPass"), None, "partial prompt");
        assert_eq!(a.feed("word: "), Some("pw\r".into()));
        assert_eq!(a.feed("\r\nSW-CORE-01#"), None);
        assert_eq!(a.phase(), Phase::Done);
        assert_eq!(a.feed("Password: "), None, "inactive after login");
    }

    #[test]
    fn linux_and_ktnos_style() {
        let mut a = AutoLogin::new("root", "toor");
        assert_eq!(a.feed("Ubuntu 24.04 LTS\nweb01 login: "), Some("root\r".into()));
        assert_eq!(a.feed("Password:"), Some("toor\r".into()));
        assert_eq!(a.feed("\nroot@web01:~$ "), None);
        assert_eq!(a.phase(), Phase::Done);

        let mut k = AutoLogin::new("admin", "x");
        assert_eq!(k.feed("KT-NOS\r\nlogin : "), Some("admin\r".into()));
        assert_eq!(k.feed("password : "), Some("x\r".into()));
        assert_eq!(k.feed("\r\nSwitch>"), None);
        assert_eq!(k.phase(), Phase::Done);
    }

    #[test]
    fn password_only_and_abort_on_failure() {
        let mut a = AutoLogin::new("", "bad");
        assert_eq!(a.feed("Password: "), Some("bad\r".into()));
        assert_eq!(a.feed("\r\n% Login invalid\r\n\r\nPassword: "), Some("bad\r".into()));
        assert_eq!(a.feed("\r\n% Login invalid\r\n\r\nPassword: "), None);
        assert_eq!(a.phase(), Phase::Aborted);
    }

    #[test]
    fn passwordless_username_only_login() {
        let mut a = AutoLogin::new("admin", "");
        assert_eq!(a.feed("login: "), Some("admin\r".into()));
        assert_eq!(a.feed("\r\nSwitch> "), None);
        assert_eq!(a.phase(), Phase::Done);
        assert!(!a.is_active());
    }
}
