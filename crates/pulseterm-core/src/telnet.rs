//! Telnet (RFC 854) client protocol state machine — no I/O, fully testable.
//!
//! Negotiates: ECHO (server), SGA (both), TTYPE (RFC 1091), NAWS (RFC 1073),
//! BINARY (both). Every other option is politely refused.

pub const IAC: u8 = 255;
pub const DONT: u8 = 254;
pub const DO: u8 = 253;
pub const WONT: u8 = 252;
pub const WILL: u8 = 251;
pub const SB: u8 = 250;
pub const SE: u8 = 240;
pub const NOP: u8 = 241;
pub const GA: u8 = 249;

pub const OPT_BINARY: u8 = 0;
pub const OPT_ECHO: u8 = 1;
pub const OPT_SGA: u8 = 3;
pub const OPT_TTYPE: u8 = 24;
pub const OPT_NAWS: u8 = 31;

const TTYPE_IS: u8 = 0;
const TTYPE_SEND: u8 = 1;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum State {
    Data,
    Iac,
    Will,
    Wont,
    Do,
    Dont,
    Sb,
    SbIac,
}

pub struct TelnetParser {
    state: State,
    sb: Vec<u8>,
    term_type: String,
    cols: u16,
    rows: u16,
    naws_enabled: bool,
    /// Options we already answered (avoid negotiation loops, RFC 1143 lite).
    local_on: [bool; 256],
    remote_on: [bool; 256],
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Parsed {
    /// Application data for the terminal.
    pub data: Vec<u8>,
    /// Bytes that must be sent back to the server.
    pub reply: Vec<u8>,
}

impl TelnetParser {
    pub fn new(term_type: &str, cols: u16, rows: u16) -> Self {
        TelnetParser {
            state: State::Data,
            sb: Vec::new(),
            term_type: term_type.to_ascii_uppercase(),
            cols,
            rows,
            naws_enabled: false,
            local_on: [false; 256],
            remote_on: [false; 256],
        }
    }

    /// Options we proactively offer when the connection opens.
    pub fn initial_negotiation(&mut self) -> Vec<u8> {
        self.local_on[OPT_NAWS as usize] = true;
        self.local_on[OPT_TTYPE as usize] = true;
        vec![IAC, WILL, OPT_NAWS, IAC, WILL, OPT_TTYPE, IAC, DO, OPT_SGA, IAC, DO, OPT_ECHO]
    }

    pub fn feed(&mut self, input: &[u8]) -> Parsed {
        let mut p = Parsed::default();
        for &b in input {
            self.state = match self.state {
                State::Data => {
                    if b == IAC {
                        State::Iac
                    } else {
                        p.data.push(b);
                        State::Data
                    }
                }
                State::Iac => match b {
                    IAC => {
                        p.data.push(IAC);
                        State::Data
                    }
                    WILL => State::Will,
                    WONT => State::Wont,
                    DO => State::Do,
                    DONT => State::Dont,
                    SB => {
                        self.sb.clear();
                        State::Sb
                    }
                    _ => State::Data, // NOP, GA, DM, BRK, …
                },
                State::Will => {
                    self.on_will(b, &mut p.reply);
                    State::Data
                }
                State::Wont => {
                    if self.remote_on[b as usize] {
                        self.remote_on[b as usize] = false;
                        p.reply.extend_from_slice(&[IAC, DONT, b]);
                    }
                    State::Data
                }
                State::Do => {
                    self.on_do(b, &mut p.reply);
                    State::Data
                }
                State::Dont => {
                    if self.local_on[b as usize] {
                        self.local_on[b as usize] = false;
                        if b == OPT_NAWS {
                            self.naws_enabled = false;
                        }
                        p.reply.extend_from_slice(&[IAC, WONT, b]);
                    }
                    State::Data
                }
                State::Sb => {
                    if b == IAC {
                        State::SbIac
                    } else {
                        if self.sb.len() < 1024 {
                            self.sb.push(b);
                        }
                        State::Sb
                    }
                }
                State::SbIac => match b {
                    SE => {
                        self.on_subnegotiation(&mut p.reply);
                        State::Data
                    }
                    IAC => {
                        self.sb.push(IAC);
                        State::Sb
                    }
                    _ => State::Data,
                },
            };
        }
        p
    }

    fn on_will(&mut self, opt: u8, reply: &mut Vec<u8>) {
        let accept = matches!(opt, OPT_ECHO | OPT_SGA | OPT_BINARY);
        if accept {
            if !self.remote_on[opt as usize] {
                self.remote_on[opt as usize] = true;
                reply.extend_from_slice(&[IAC, DO, opt]);
            }
        } else {
            reply.extend_from_slice(&[IAC, DONT, opt]);
        }
    }

    fn on_do(&mut self, opt: u8, reply: &mut Vec<u8>) {
        match opt {
            OPT_NAWS => {
                if !self.local_on[opt as usize] {
                    self.local_on[opt as usize] = true;
                    reply.extend_from_slice(&[IAC, WILL, opt]);
                }
                self.naws_enabled = true;
                reply.extend_from_slice(&self.naws_bytes());
            }
            OPT_TTYPE | OPT_SGA | OPT_BINARY => {
                if !self.local_on[opt as usize] {
                    self.local_on[opt as usize] = true;
                    reply.extend_from_slice(&[IAC, WILL, opt]);
                }
            }
            _ => reply.extend_from_slice(&[IAC, WONT, opt]),
        }
    }

    fn on_subnegotiation(&mut self, reply: &mut Vec<u8>) {
        if self.sb.len() >= 2 && self.sb[0] == OPT_TTYPE && self.sb[1] == TTYPE_SEND {
            reply.extend_from_slice(&[IAC, SB, OPT_TTYPE, TTYPE_IS]);
            reply.extend_from_slice(self.term_type.as_bytes());
            reply.extend_from_slice(&[IAC, SE]);
        }
        self.sb.clear();
    }

    fn naws_bytes(&self) -> Vec<u8> {
        let mut v = vec![IAC, SB, OPT_NAWS];
        for b in self.cols.to_be_bytes().into_iter().chain(self.rows.to_be_bytes()) {
            v.push(b);
            if b == IAC {
                v.push(IAC);
            }
        }
        v.extend_from_slice(&[IAC, SE]);
        v
    }

    /// Update window size; returns bytes to send if NAWS is active.
    pub fn resize(&mut self, cols: u16, rows: u16) -> Option<Vec<u8>> {
        self.cols = cols;
        self.rows = rows;
        self.naws_enabled.then(|| self.naws_bytes())
    }

    pub fn server_echoes(&self) -> bool {
        self.remote_on[OPT_ECHO as usize]
    }
}

/// Escape user input for the wire: `IAC` doubled; a bare `CR` becomes `CR LF`
/// (NVT newline, like PuTTY's default).
pub fn encode_input(input: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(input.len() + 4);
    let mut i = 0;
    while i < input.len() {
        let b = input[i];
        match b {
            IAC => out.extend_from_slice(&[IAC, IAC]),
            b'\r' => {
                out.extend_from_slice(b"\r\n");
                if input.get(i + 1) == Some(&b'\n') {
                    i += 1;
                }
            }
            _ => out.push(b),
        }
        i += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_data_passes_through() {
        let mut t = TelnetParser::new("xterm-256color", 80, 24);
        let p = t.feed(b"User Access Verification\r\n");
        assert_eq!(p.data, b"User Access Verification\r\n");
        assert!(p.reply.is_empty());
    }

    #[test]
    fn escaped_iac_in_data() {
        let mut t = TelnetParser::new("xterm", 80, 24);
        assert_eq!(t.feed(&[b'a', IAC, IAC, b'b']).data, vec![b'a', 0xFF, b'b']);
    }

    #[test]
    fn negotiation_replies() {
        let mut t = TelnetParser::new("xterm", 100, 40);
        let p = t.feed(&[IAC, WILL, OPT_ECHO, IAC, WILL, OPT_SGA, IAC, DO, OPT_TTYPE, IAC, DO, 39 /* NEW-ENVIRON */, IAC, WILL, 5]);
        assert_eq!(
            p.reply,
            vec![IAC, DO, OPT_ECHO, IAC, DO, OPT_SGA, IAC, WILL, OPT_TTYPE, IAC, WONT, 39, IAC, DONT, 5]
        );
        assert!(t.server_echoes());
        // Repeated WILL ECHO must not loop.
        assert!(t.feed(&[IAC, WILL, OPT_ECHO]).reply.is_empty());
    }

    #[test]
    fn naws_and_resize() {
        let mut t = TelnetParser::new("xterm", 80, 24);
        assert_eq!(t.resize(90, 30), None, "NAWS not yet negotiated");
        let p = t.feed(&[IAC, DO, OPT_NAWS]);
        assert_eq!(p.reply, vec![IAC, WILL, OPT_NAWS, IAC, SB, OPT_NAWS, 0, 90, 0, 30, IAC, SE]);
        // 255 columns must be IAC-escaped inside the subnegotiation.
        assert_eq!(t.resize(255, 24).unwrap(), vec![IAC, SB, OPT_NAWS, 0, 255, 255, 0, 24, IAC, SE]);
    }

    #[test]
    fn ttype_subnegotiation_split_across_chunks() {
        let mut t = TelnetParser::new("xterm-256color", 80, 24);
        let a = t.feed(&[b'x', IAC, SB, OPT_TTYPE]);
        assert_eq!(a.data, b"x");
        let b = t.feed(&[1, IAC, SE, b'y']);
        let mut expected = vec![IAC, SB, OPT_TTYPE, 0];
        expected.extend_from_slice(b"XTERM-256COLOR");
        expected.extend_from_slice(&[IAC, SE]);
        assert_eq!(b.reply, expected);
        assert_eq!(b.data, b"y");
    }

    #[test]
    fn input_encoding() {
        assert_eq!(encode_input(b"show ver\r"), b"show ver\r\n");
        assert_eq!(encode_input(b"a\r\nb"), b"a\r\nb");
        assert_eq!(encode_input(&[0xFF]), vec![0xFF, 0xFF]);
    }
}
