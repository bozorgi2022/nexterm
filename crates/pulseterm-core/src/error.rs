use thiserror::Error;

#[derive(Debug, Error)]
pub enum Error {
    #[error("invalid password or corrupted data")]
    InvalidPassword,
    #[error("vault is locked")]
    Locked,
    #[error("vault already exists")]
    AlreadyExists,
    #[error("vault not found")]
    NotFound,
    #[error("unsupported format: {0}")]
    Format(String),
    #[error("invalid key derivation parameters: {0}")]
    KdfParams(String),
    #[error("cryptography error: {0}")]
    Crypto(String),
    #[error("validation error: {0}")]
    Validation(String),
    #[error("parse error: {0}")]
    Parse(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("CSV error: {0}")]
    Csv(#[from] csv::Error),
}

pub type Result<T> = std::result::Result<T, Error>;
