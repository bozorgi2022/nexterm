//! PulseTerm core library.
//!
//! Everything that can be tested without a network connection or a GUI lives here:
//! cryptography, the encrypted vault, data model, backup/export, importers,
//! merge logic, the Telnet protocol state machine, PTY auto-login detection and
//! transcript redaction. The Tauri application crate only wires these to I/O.

pub mod autoenable;
pub mod autologin;
pub mod backup;
pub mod capture;
pub mod configs;
pub mod crypto;
pub mod diff;
pub mod error;
pub mod import;
pub mod known_hosts;
pub mod merge;
pub mod model;
pub mod prompt;
pub mod redact;
pub mod secret;
pub mod store;
pub mod telnet;
pub mod transcript;
pub mod utf8;
pub mod vault;

pub use error::{Error, Result};

/// Seconds since the Unix epoch (0 if the clock is before 1970).
pub fn now_unix() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}
