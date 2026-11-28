//! Session transcript writer: ANSI-stripped, line-buffered, redacted.

use crate::redact::{strip_ansi, Redactor};
use std::io::Write;

pub struct TranscriptWriter<W: Write> {
    out: W,
    redactor: Redactor,
    pending: String,
}

impl<W: Write> TranscriptWriter<W> {
    pub fn new(mut out: W, redactor: Redactor, header: &str) -> std::io::Result<Self> {
        if !header.is_empty() {
            writeln!(out, "{header}")?;
        }
        Ok(TranscriptWriter { out, redactor, pending: String::new() })
    }

    /// Feed terminal output text. Complete lines are written immediately;
    /// a trailing partial line is held back so secrets split across chunks are still caught.
    pub fn feed(&mut self, text: &str) -> std::io::Result<()> {
        self.pending.push_str(text);
        while let Some(pos) = self.pending.find('\n') {
            let line: String = self.pending.drain(..=pos).collect();
            let clean = strip_ansi(line.trim_end_matches(['\n', '\r']));
            writeln!(self.out, "{}", self.redactor.redact(&clean))?;
        }
        // Avoid unbounded growth on output that never emits a newline.
        if self.pending.len() > 64 * 1024 {
            let chunk = std::mem::take(&mut self.pending);
            write!(self.out, "{}", self.redactor.redact(&strip_ansi(&chunk)))?;
        }
        Ok(())
    }

    pub fn finish(mut self) -> std::io::Result<W> {
        if !self.pending.is_empty() {
            let chunk = std::mem::take(&mut self.pending);
            writeln!(self.out, "{}", self.redactor.redact(&strip_ansi(&chunk)))?;
        }
        self.out.flush()?;
        Ok(self.out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_redacted_clean_lines() {
        let red = Redactor::new(vec!["SuperSecret1".to_string()]);
        let mut t = TranscriptWriter::new(Vec::new(), red, "# log").unwrap();
        t.feed("sw1# show run\r\n enable secret 5 $1$abc\r\n username a pass").unwrap();
        t.feed("word 0 SuperSec").unwrap();
        t.feed("ret1\r\n\x1b[32mdone\x1b[0m").unwrap();
        let out = String::from_utf8(t.finish().unwrap()).unwrap();
        assert_eq!(
            out,
            "# log\nsw1# show run\n enable secret 5 ********\n username a password 0 ********\ndone\n"
        );
        assert!(!out.contains("SuperSecret1"));
    }
}
