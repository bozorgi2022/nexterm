//! Optional OS keychain integration (Windows Credential Manager / Linux Secret
//! Service / macOS Keychain) holding the vault data key for quick unlock.

use crate::error::CmdResult;
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use keyring::Entry;
use zeroize::Zeroizing;

const SERVICE: &str = "PulseTerm";
const ACCOUNT: &str = "vault-data-key";

fn entry() -> CmdResult<Entry> {
    Ok(Entry::new(SERVICE, ACCOUNT)?)
}

pub fn store_dek(dek: &[u8]) -> CmdResult<()> {
    let encoded = Zeroizing::new(B64.encode(dek));
    entry()?.set_password(&encoded)?;
    Ok(())
}

pub fn load_dek() -> CmdResult<Option<Zeroizing<Vec<u8>>>> {
    match entry()?.get_password() {
        Ok(s) => {
            let s = Zeroizing::new(s);
            Ok(B64.decode(s.as_bytes()).ok().map(Zeroizing::new))
        }
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

pub fn delete_dek() -> CmdResult<()> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}
