//! Headless command capture (bulk run, config backup) — an I/O-free state machine.
//!
//! The driver feeds device output (`feed`) and a clock (`tick`), and performs the
//! returned [`Action`]s. Flow: learn the prompt (prompt seen + output idle) →
//! optional `enable` → optional pager-off command → each command in turn, collecting
//! output until the prompt returns. `--More--` pagers are answered automatically.

use crate::prompt::{is_pager, is_privileged_prompt, is_prompt, is_user_prompt, last_line, prompt_base};
use crate::redact::strip_ansi;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

const LEARN_IDLE_MS: u64 = 400;
const FALLBACK_IDLE_MS: u64 = 1200;
const LEARN_TIMEOUT_MS: u64 = 25_000;

#[derive(Clone, Debug, Default)]
pub struct CaptureConfig {
    pub commands: Vec<String>,
    pub pager_off: Option<String>,
    pub enable_secret: Option<String>,
    /// Max time to wait for one command's prompt to come back.
    pub command_timeout_ms: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandOutput {
    pub command: String,
    pub output: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Action {
    Send(String),
    Done { results: Vec<CommandOutput>, warnings: Vec<String> },
    Fail(String),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Phase {
    Learn,
    EnableSent,
    EnablePasswordSent,
    Running,
    Finished,
}

pub struct Capture {
    cfg: CaptureConfig,
    queue: VecDeque<(String, bool)>,
    current: Option<(String, bool)>,
    phase: Phase,
    buf: String,
    base: Option<String>,
    results: Vec<CommandOutput>,
    warnings: Vec<String>,
    last_rx: u64,
    phase_started: u64,
}

impl Capture {
    pub fn new(mut cfg: CaptureConfig, now: u64) -> Self {
        if cfg.command_timeout_ms == 0 {
            cfg.command_timeout_ms = 60_000;
        }
        let mut queue: VecDeque<(String, bool)> = VecDeque::new();
        if let Some(p) = &cfg.pager_off {
            queue.push_back((p.clone(), false));
        }
        for c in cfg.commands.iter().map(|c| c.trim()).filter(|c| !c.is_empty()) {
            queue.push_back((c.to_owned(), true));
        }
        Capture {
            cfg,
            queue,
            current: None,
            phase: Phase::Learn,
            buf: String::new(),
            base: None,
            results: vec![],
            warnings: vec![],
            last_rx: now,
            phase_started: now,
        }
    }

    pub fn is_finished(&self) -> bool {
        self.phase == Phase::Finished
    }

    pub fn feed(&mut self, text: &str, now: u64) -> Vec<Action> {
        if self.phase == Phase::Finished {
            return vec![];
        }
        self.last_rx = now;
        self.buf.push_str(&strip_ansi(text));
        let mut out = vec![];
        if is_pager(&self.buf) {
            // Drop the pager line and ask for the next page.
            let cut = self.buf.rfind(['\n', '\r']).map(|i| i + 1).unwrap_or(0);
            self.buf.truncate(cut);
            out.push(Action::Send(" ".into()));
            return out;
        }
        self.step(now, false, &mut out);
        out
    }

    pub fn tick(&mut self, now: u64) -> Vec<Action> {
        let mut out = vec![];
        if self.phase == Phase::Finished {
            return out;
        }
        let timeout = if self.phase == Phase::Learn { LEARN_TIMEOUT_MS } else { self.cfg.command_timeout_ms };
        if now.saturating_sub(self.phase_started) > timeout {
            self.phase = Phase::Finished;
            let what = match &self.current {
                Some((c, _)) => format!("timed out waiting for the prompt after '{c}'"),
                None => "no CLI prompt detected (login failed or unknown prompt)".to_string(),
            };
            out.push(Action::Fail(what));
            return out;
        }
        self.step(now, true, &mut out);
        out
    }

    fn idle(&self, now: u64, ms: u64) -> bool {
        now.saturating_sub(self.last_rx) >= ms
    }

    fn step(&mut self, now: u64, from_tick: bool, out: &mut Vec<Action>) {
        let line = last_line(&self.buf).to_owned();
        match self.phase {
            Phase::Learn => {
                if from_tick && is_prompt(&line) && self.idle(now, LEARN_IDLE_MS) {
                    self.base = Some(prompt_base(&line));
                    if self.cfg.enable_secret.is_some() && is_user_prompt(&line) {
                        self.buf.clear();
                        self.enter(Phase::EnableSent, now);
                        out.push(Action::Send("enable\r".into()));
                    } else {
                        self.next_command(now, out);
                    }
                }
            }
            Phase::EnableSent => {
                let l = line.to_ascii_lowercase();
                if l.trim_end().ends_with(':') && l.contains("pass") {
                    self.buf.clear();
                    self.enter(Phase::EnablePasswordSent, now);
                    out.push(Action::Send(format!("{}\r", self.cfg.enable_secret.clone().unwrap_or_default())));
                } else if is_privileged_prompt(&line) {
                    self.next_command(now, out);
                } else if is_user_prompt(&line) && self.buf.contains('\n') {
                    self.warnings.push("enable was rejected; continuing in user mode".into());
                    self.next_command(now, out);
                }
            }
            Phase::EnablePasswordSent => {
                if is_privileged_prompt(&line) {
                    self.next_command(now, out);
                } else if is_user_prompt(&line) || (line.to_ascii_lowercase().contains("pass") && line.ends_with(':')) {
                    self.warnings.push("enable secret was rejected; continuing in user mode".into());
                    if !is_user_prompt(&line) {
                        out.push(Action::Send("\x03".into()));
                    }
                    self.next_command(now, out);
                }
            }
            Phase::Running => {
                let same_device = self.base.as_ref().is_some_and(|b| prompt_base(&line) == *b);
                let done_exact = is_prompt(&line) && same_device && self.buf.contains('\n');
                let done_idle = from_tick && is_prompt(&line) && self.idle(now, FALLBACK_IDLE_MS) && self.buf.contains('\n');
                if done_exact || done_idle {
                    if let Some((cmd, record)) = self.current.take() {
                        if record {
                            self.results.push(CommandOutput { output: clean_output(&self.buf, &cmd), command: cmd });
                        }
                    }
                    self.next_command(now, out);
                }
            }
            Phase::Finished => {}
        }
    }

    fn enter(&mut self, p: Phase, now: u64) {
        self.phase = p;
        self.phase_started = now;
    }

    fn next_command(&mut self, now: u64, out: &mut Vec<Action>) {
        self.buf.clear();
        match self.queue.pop_front() {
            Some((cmd, record)) => {
                out.push(Action::Send(format!("{cmd}\r")));
                self.current = Some((cmd, record));
                self.enter(Phase::Running, now);
            }
            None => {
                self.phase = Phase::Finished;
                out.push(Action::Done { results: std::mem::take(&mut self.results), warnings: std::mem::take(&mut self.warnings) });
            }
        }
    }
}

/// Remove the echoed command, the trailing prompt and CR noise from captured output.
pub fn clean_output(raw: &str, command: &str) -> String {
    let text = raw.replace("\r\n", "\n").replace('\r', "\n");
    let mut lines: Vec<&str> = text.lines().collect();
    if lines.first().is_some_and(|l| l.trim().ends_with(command.trim()) || l.trim().is_empty()) {
        lines.remove(0);
    }
    while lines.last().is_some_and(|l| l.trim().is_empty() || is_prompt(l)) {
        lines.pop();
    }
    while lines.first().is_some_and(|l| l.trim().is_empty()) {
        lines.remove(0);
    }
    lines.iter().map(|l| l.trim_end()).collect::<Vec<_>>().join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg(cmds: &[&str], enable: Option<&str>) -> CaptureConfig {
        CaptureConfig {
            commands: cmds.iter().map(|s| s.to_string()).collect(),
            pager_off: Some("terminal length 0".into()),
            enable_secret: enable.map(Into::into),
            command_timeout_ms: 5000,
        }
    }

    fn sends(a: &[Action]) -> Vec<String> {
        a.iter().filter_map(|x| if let Action::Send(s) = x { Some(s.clone()) } else { None }).collect()
    }

    #[test]
    fn cisco_flow_with_enable_pager_and_two_commands() {
        let mut c = Capture::new(cfg(&["show version", "show clock"], Some("en4ble")), 0);
        assert!(c.feed("\r\nBanner text\r\nSW1>", 10).is_empty(), "waits for idle before trusting the prompt");
        assert_eq!(sends(&c.tick(500)), vec!["enable\r"]);
        assert_eq!(sends(&c.feed("enable\r\nPassword: ", 600)), vec!["en4ble\r"]);
        assert_eq!(sends(&c.feed("\r\nSW1#", 700)), vec!["terminal length 0\r"]);
        assert_eq!(sends(&c.feed("terminal length 0\r\nSW1#", 800)), vec!["show version\r"]);
        assert_eq!(sends(&c.feed("show version\r\nCisco IOS 17.9\r\n --More-- ", 900)), vec![" "]);
        assert_eq!(sends(&c.feed("uptime is 3 weeks\r\nSW1#", 1000)), vec!["show clock\r"]);
        let done = c.feed("show clock\r\n*10:00:00 UTC\r\nSW1#", 1100);
        match &done[..] {
            [Action::Done { results, warnings }] => {
                assert_eq!(results.len(), 2);
                assert_eq!(results[0], CommandOutput { command: "show version".into(), output: "Cisco IOS 17.9\nuptime is 3 weeks".into() });
                assert_eq!(results[1].output, "*10:00:00 UTC");
                assert!(warnings.is_empty());
            }
            other => panic!("{other:?}"),
        }
        assert!(c.is_finished());
    }

    #[test]
    fn config_mode_prompt_counts_as_same_device() {
        let mut c = Capture::new(CaptureConfig { commands: vec!["conf t".into()], ..Default::default() }, 0);
        c.feed("R1#", 0);
        assert_eq!(sends(&c.tick(500)), vec!["conf t\r"]);
        assert!(matches!(&c.feed("conf t\r\nEnter configuration commands\r\nR1(config)#", 600)[..], [Action::Done { .. }]));
    }

    #[test]
    fn rejected_enable_continues_with_warning() {
        let mut c = Capture::new(cfg(&["show ver"], Some("bad")), 0);
        c.feed("sw>", 0);
        c.tick(500);
        c.feed("enable\r\nPassword: ", 600);
        let a = c.feed("\r\n% Access denied\r\n\r\nsw>", 700);
        assert_eq!(sends(&a), vec!["terminal length 0\r"]);
        c.feed("terminal length 0\r\nsw>", 800);
        match &c.feed("show ver\r\nv1\r\nsw>", 900)[..] {
            [Action::Done { warnings, .. }] => assert_eq!(warnings.len(), 1),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn timeouts() {
        let mut c = Capture::new(cfg(&["x"], None), 0);
        c.feed("login banner without prompt", 0);
        assert!(matches!(&c.tick(LEARN_TIMEOUT_MS + 1)[..], [Action::Fail(_)]));
        let mut c = Capture::new(CaptureConfig { commands: vec!["slow".into()], command_timeout_ms: 1000, ..Default::default() }, 0);
        c.feed("h#", 0);
        c.tick(500);
        c.feed("slow\r\nworking...", 600);
        assert!(matches!(&c.tick(1600)[..], [Action::Fail(m)] if m.contains("slow")));
    }

    #[test]
    fn linux_and_mikrotik_prompts() {
        let mut c = Capture::new(CaptureConfig { commands: vec!["uptime".into()], ..Default::default() }, 0);
        c.feed("Welcome\r\n\x1b[1;32mdeploy@web01\x1b[0m:~$ ", 0);
        assert_eq!(sends(&c.tick(500)), vec!["uptime\r"]);
        match &c.feed("uptime\r\n 10:00 up 3 days\r\ndeploy@web01:~$ ", 600)[..] {
            [Action::Done { results, .. }] => assert_eq!(results[0].output, " 10:00 up 3 days", "leading alignment kept"),
            other => panic!("{other:?}"),
        }
        let mut m = Capture::new(CaptureConfig { commands: vec!["/export".into()], ..Default::default() }, 0);
        m.feed("[admin@MikroTik] > ", 0);
        assert_eq!(sends(&m.tick(500)), vec!["/export\r"], "MikroTik '>' is not treated as user mode");
    }

    #[test]
    fn cleaning() {
        assert_eq!(clean_output("sw#show run\r\nline1\r\nline2  \r\n\r\nsw#", "show run"), "line1\nline2");
    }
}
