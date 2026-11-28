use serde::Serialize;

/// Error returned to the frontend: a stable `code` plus a human message.
#[derive(Debug, Clone, Serialize)]
pub struct CmdError {
    pub code: String,
    pub message: String,
}

impl CmdError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        CmdError { code: code.into(), message: message.into() }
    }
}

impl std::fmt::Display for CmdError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for CmdError {}

impl From<pulseterm_core::Error> for CmdError {
    fn from(e: pulseterm_core::Error) -> Self {
        use pulseterm_core::Error as E;
        let code = match &e {
            E::InvalidPassword => "invalid_password",
            E::Locked => "locked",
            E::AlreadyExists => "already_exists",
            E::NotFound => "not_found",
            E::Validation(_) => "validation",
            E::KdfParams(_) | E::Format(_) | E::Parse(_) | E::Json(_) | E::Csv(_) => "format",
            E::Crypto(_) => "crypto",
            E::Io(_) => "io",
        };
        CmdError::new(code, e.to_string())
    }
}

impl From<std::io::Error> for CmdError {
    fn from(e: std::io::Error) -> Self {
        CmdError::new("io", e.to_string())
    }
}

impl From<russh::Error> for CmdError {
    fn from(e: russh::Error) -> Self {
        CmdError::new("ssh", e.to_string())
    }
}

impl From<russh::keys::Error> for CmdError {
    fn from(e: russh::keys::Error) -> Self {
        CmdError::new("ssh_key", e.to_string())
    }
}

impl From<russh_sftp::client::error::Error> for CmdError {
    fn from(e: russh_sftp::client::error::Error) -> Self {
        CmdError::new("sftp", e.to_string())
    }
}

impl From<keyring::Error> for CmdError {
    fn from(e: keyring::Error) -> Self {
        CmdError::new("keychain", e.to_string())
    }
}

impl From<tauri::Error> for CmdError {
    fn from(e: tauri::Error) -> Self {
        CmdError::new("tauri", e.to_string())
    }
}

pub type CmdResult<T> = Result<T, CmdError>;
