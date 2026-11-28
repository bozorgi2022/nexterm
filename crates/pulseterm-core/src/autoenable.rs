//! Automatic privileged mode (`enable`) for Cisco-like CLIs in interactive sessions.
//!
//! Watches output for a user-EXEC prompt (`sw1>`), sends `enable`, answers the
//! `Password:` prompt with the stored enable secret exactly once, and stops.
//! It never retries a rejected secret (avoids lockouts / AAA alarms).

use crate::prompt::{is_privileged_prompt, is_user_prompt, last_line};
use regex::Regex;
use std::sync::OnceLock;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EnablePhase {
    WaitPrompt,
    WaitPassword,
    WaitResult,
    Done,
    Aborted,
}

fn re_pass() -> &'static Regex {
    static R: OnceLock<Regex> = OnceLock::new();
    R.get_or_init(|| Regex::new(r"(?i)pass(word)?\s*:\s*$").unwrap())
}

pub struct AutoEnable {
    secret: String,
    phase: EnablePhase,
    buffer: String,
}

impl AutoEnable {
    pub fn new(secret: impl Into<String>) -> Self {
        AutoEnable { secret: secret.into(), phase: EnablePhase::WaitPrompt, buffer: String::new() }
    }

    pub fn phase(&self) -> EnablePhase {
        self.phase
    }

    pub fn is_active(&self) -> bool {
        matches!(self.phase, EnablePhase::WaitPrompt | EnablePhase::WaitPassword | EnablePhase::WaitResult)
    }

    /// Feed ANSI-stripped output; returns text to send, if any.
    pub fn feed(&mut self, output: &str) -> Option<String> {
        if !self.is_active() {
            return None;
        }
        self.buffer.push_str(output);
        if self.buffer.len() > 4096 {
            let keep = self.buffer.len() - 1024;
            let cut = (keep..self.buffer.len()).find(|i| self.buffer.is_char_boundary(*i)).unwrap_or(0);
            self.buffer.drain(..cut);
        }
        let line = last_line(&self.buffer).to_owned();
        let lower = self.buffer.to_ascii_lowercase();
        match self.phase {
            EnablePhase::WaitPrompt => {
                if is_privileged_prompt(&line) {
                    self.phase = EnablePhase::Done; // already privileged
                } else if is_user_prompt(&line) {
                    self.buffer.clear();
                    self.phase = EnablePhase::WaitPassword;
                    return Some("enable\r".into());
                }
            }
            EnablePhase::WaitPassword => {
                if re_pass().is_match(&line) {
                    self.buffer.clear();
                    self.phase = EnablePhase::WaitResult;
                    return Some(format!("{}\r", self.secret));
                } else if is_privileged_prompt(&line) {
                    self.phase = EnablePhase::Done; // no enable secret configured
                } else if lower.contains("% ") || is_user_prompt(&line) {
                    self.phase = EnablePhase::Aborted; // e.g. "% Invalid input"
                }
            }
            EnablePhase::WaitResult => {
                if is_privileged_prompt(&line) {
                    self.phase = EnablePhase::Done;
                } else if is_user_prompt(&line) || re_pass().is_match(&line) || lower.contains("denied") || lower.contains("bad secret") {
                    self.phase = EnablePhase::Aborted;
                }
            }
            EnablePhase::Done | EnablePhase::Aborted => {}
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enables_once() {
        let mut e = AutoEnable::new("s3cret");
        assert_eq!(e.feed("\r\nSW-ACC-01>"), Some("enable\r".into()));
        assert_eq!(e.feed("enable\r\nPassword: "), Some("s3cret\r".into()));
        assert_eq!(e.feed("\r\nSW-ACC-01#"), None);
        assert_eq!(e.phase(), EnablePhase::Done);
        assert_eq!(e.feed("SW-ACC-01>"), None, "inactive after success");
    }

    #[test]
    fn already_privileged_or_no_secret_needed() {
        let mut e = AutoEnable::new("x");
        e.feed("Last login...\r\nnx-core# ");
        assert_eq!(e.phase(), EnablePhase::Done);
        let mut e = AutoEnable::new("x");
        assert!(e.feed("sw>").is_some());
        e.feed("enable\r\nsw#");
        assert_eq!(e.phase(), EnablePhase::Done);
    }

    #[test]
    fn wrong_secret_is_not_retried() {
        let mut e = AutoEnable::new("bad");
        e.feed("sw>");
        e.feed("Password:");
        assert_eq!(e.feed("\r\n% Access denied\r\n\r\nsw>"), None);
        assert_eq!(e.phase(), EnablePhase::Aborted);
        let mut e = AutoEnable::new("bad");
        e.feed("sw>");
        e.feed("Password:");
        assert_eq!(e.feed("\r\nPassword: "), None, "re-prompt means rejected");
        assert_eq!(e.phase(), EnablePhase::Aborted);
    }

    #[test]
    fn mikrotik_is_ignored() {
        let mut e = AutoEnable::new("x");
        assert_eq!(e.feed("[admin@MikroTik] >"), None);
        assert_eq!(e.phase(), EnablePhase::WaitPrompt);
    }
}
