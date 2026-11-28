//! Data model shared with the frontend (serialized as camelCase JSON).

use crate::secret::Secret;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Protocol {
    #[default]
    Ssh,
    Telnet,
    /// Local serial console (COM3, /dev/ttyUSB0). `host` holds the port name.
    Serial,
}

impl Protocol {
    pub fn default_port(self) -> u16 {
        match self {
            Protocol::Ssh => 22,
            Protocol::Telnet => 23,
            Protocol::Serial => 0,
        }
    }
    pub fn parse(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "ssh" | "ssh2" | "sftp" => Some(Protocol::Ssh),
            "telnet" => Some(Protocol::Telnet),
            "serial" | "console" | "com" => Some(Protocol::Serial),
            _ => None,
        }
    }
    pub fn is_network(self) -> bool {
        self != Protocol::Serial
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Parity {
    #[default]
    None,
    Odd,
    Even,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FlowControl {
    #[default]
    None,
    Software,
    Hardware,
}

/// Serial line settings (default 9600 8N1, no flow control — the Cisco console default).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SerialConfig {
    pub baud_rate: u32,
    pub data_bits: u8,
    pub parity: Parity,
    pub stop_bits: u8,
    pub flow_control: FlowControl,
}

impl Default for SerialConfig {
    fn default() -> Self {
        SerialConfig { baud_rate: 9600, data_bits: 8, parity: Parity::None, stop_bits: 1, flow_control: FlowControl::None }
    }
}

impl SerialConfig {
    pub fn validate(&self) -> crate::Result<()> {
        if !(50..=4_000_000).contains(&self.baud_rate) {
            return Err(crate::Error::Validation(format!("invalid baud rate {}", self.baud_rate)));
        }
        if !(5..=8).contains(&self.data_bits) {
            return Err(crate::Error::Validation("data bits must be 5-8".into()));
        }
        if !(1..=2).contains(&self.stop_bits) {
            return Err(crate::Error::Validation("stop bits must be 1 or 2".into()));
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceType {
    LinuxServer,
    Core,
    Distribution,
    Access,
    Industrial,
    RouterFirewall,
    Mikrotik,
    #[default]
    Other,
}

impl DeviceType {
    pub fn parse(s: &str) -> Option<Self> {
        let n = s.trim().to_ascii_lowercase().replace(['-', ' '], "_");
        Some(match n.as_str() {
            "linux_server" | "linux" | "server" => DeviceType::LinuxServer,
            "core" => DeviceType::Core,
            "distribution" | "dist" => DeviceType::Distribution,
            "access" => DeviceType::Access,
            "industrial" | "kt_nos" => DeviceType::Industrial,
            "router_firewall" | "router" | "firewall" | "fw" => DeviceType::RouterFirewall,
            "mikrotik" => DeviceType::Mikrotik,
            "other" | "" => DeviceType::Other,
            _ => return None,
        })
    }

    pub fn is_network(self) -> bool {
        !matches!(self, DeviceType::LinuxServer | DeviceType::Other)
    }

    /// Best-effort guess from a session name / host for imported sessions.
    pub fn guess(name: &str, protocol: Protocol) -> Self {
        let n = name.to_ascii_lowercase();
        let has = |keys: &[&str]| keys.iter().any(|k| n.contains(k));
        if has(&["mikrotik", "mt-", "routeros", "ccr", "rb-"]) {
            DeviceType::Mikrotik
        } else if has(&["kt-nos", "ktnos", "industrial", "ind-", "plc", "scada", "sae"]) {
            DeviceType::Industrial
        } else if has(&["core", "nexus", "n9k", "n7k", "n5k"]) {
            DeviceType::Core
        } else if has(&["dist", "agg"]) {
            DeviceType::Distribution
        } else if has(&["fw", "firewall", "fortigate", "asa", "rtr", "router", "gw-", "palo"]) {
            DeviceType::RouterFirewall
        } else if has(&["access", "acc-", "asw", "edge"]) {
            DeviceType::Access
        } else if has(&["sw", "switch"]) {
            DeviceType::Access
        } else if has(&["srv", "server", "linux", "ubuntu", "centos", "debian", "rhel", "web", "db", "app"]) {
            DeviceType::LinuxServer
        } else if protocol == Protocol::Ssh {
            DeviceType::LinuxServer
        } else {
            DeviceType::Other
        }
    }

    pub fn default_os(self) -> OsProfile {
        match self {
            DeviceType::LinuxServer => OsProfile::Linux,
            DeviceType::Core | DeviceType::Distribution | DeviceType::Access => OsProfile::CiscoIos,
            DeviceType::Industrial => OsProfile::KtNos,
            DeviceType::Mikrotik => OsProfile::Mikrotik,
            DeviceType::RouterFirewall | DeviceType::Other => OsProfile::Generic,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OsProfile {
    Linux,
    CiscoIos,
    CiscoNxos,
    KtNos,
    Mikrotik,
    #[default]
    Generic,
}

impl OsProfile {
    pub fn parse(s: &str) -> Option<Self> {
        let n = s.trim().to_ascii_lowercase().replace(['-', ' '], "_");
        Some(match n.as_str() {
            "linux" => OsProfile::Linux,
            "cisco_ios" | "ios" | "cisco" => OsProfile::CiscoIos,
            "cisco_nxos" | "nxos" | "nx_os" => OsProfile::CiscoNxos,
            "kt_nos" | "ktnos" => OsProfile::KtNos,
            "mikrotik" | "routeros" => OsProfile::Mikrotik,
            "generic" | "" => OsProfile::Generic,
            _ => return None,
        })
    }

    /// Profiles whose devices use a `>` user prompt + `enable` for privileged mode.
    pub fn supports_enable(self) -> bool {
        matches!(self, OsProfile::CiscoIos | OsProfile::CiscoNxos | OsProfile::KtNos | OsProfile::Generic)
    }

    /// Command that prints the full running configuration (for config backups).
    pub fn config_command(self) -> Option<&'static str> {
        match self {
            OsProfile::CiscoIos | OsProfile::CiscoNxos | OsProfile::KtNos => Some("show running-config"),
            OsProfile::Mikrotik => Some("/export"),
            OsProfile::Linux | OsProfile::Generic => None,
        }
    }

    /// Command that disables output paging, sent before captured commands.
    pub fn pager_off_command(self) -> Option<&'static str> {
        match self {
            OsProfile::CiscoIos | OsProfile::CiscoNxos | OsProfile::KtNos | OsProfile::Generic => Some("terminal length 0"),
            OsProfile::Linux | OsProfile::Mikrotik => None,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthMethod {
    #[default]
    Password,
    PublicKey,
    KeyboardInteractive,
    /// `none`/password SSH auth or Telnet, followed by an in-shell login prompt
    /// (`Username:` / `Password:`) answered automatically.
    PtyInteractive,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub order: i64,
    /// Credential used by sessions in this folder (and sub-folders) that have none of their own.
    pub default_credential_id: Option<String>,
    /// Optional accent color for the folder icon, e.g. `#22d3ee`.
    pub color: Option<String>,
}

/// SSH algorithm negotiation policy.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SshProfile {
    /// Modern algorithms only (curve25519, chacha20/aes-gcm/ctr, ed25519, rsa-sha2).
    #[default]
    Modern,
    /// Modern first, legacy appended (a modern server is never downgraded).
    Compatible,
    /// Legacy first — for old gear that misbehaves when offered modern algorithms first.
    Legacy,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Session {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub protocol: Protocol,
    pub device_type: DeviceType,
    pub os_profile: OsProfile,
    pub description: String,
    pub unit: String,
    pub floor: String,
    pub role: String,
    pub tags: Vec<String>,
    pub folder_id: Option<String>,
    pub order: i64,
    pub username: String,
    pub auth_method: AuthMethod,
    pub credential_id: Option<String>,
    pub jump_host_id: Option<String>,
    pub legacy_algorithms: bool,
    pub sftp_enabled: bool,
    pub keepalive_secs: u32,
    /// Send `enable` + the credential's enable secret when a `>` prompt appears.
    pub auto_enable: bool,
    pub serial: SerialConfig,
    /// Overrides `legacy_algorithms` when set (older vaults only have the boolean).
    pub ssh_profile: Option<SshProfile>,
    /// Unix time of the last successful connection (0 = never).
    pub last_connected_at: u64,
}

impl Default for Session {
    fn default() -> Self {
        Session {
            id: String::new(),
            name: String::new(),
            host: String::new(),
            port: 22,
            protocol: Protocol::Ssh,
            device_type: DeviceType::Other,
            os_profile: OsProfile::Generic,
            description: String::new(),
            unit: String::new(),
            floor: String::new(),
            role: String::new(),
            tags: Vec::new(),
            folder_id: None,
            order: 0,
            username: String::new(),
            auth_method: AuthMethod::Password,
            credential_id: None,
            jump_host_id: None,
            legacy_algorithms: false,
            sftp_enabled: false,
            keepalive_secs: 30,
            auto_enable: true,
            serial: SerialConfig::default(),
            ssh_profile: None,
            last_connected_at: 0,
        }
    }
}

impl Session {
    /// Identity used to detect duplicates on import.
    pub fn effective_ssh_profile(&self) -> SshProfile {
        self.ssh_profile.unwrap_or(if self.legacy_algorithms { SshProfile::Compatible } else { SshProfile::Modern })
    }

    pub fn identity(&self) -> (Protocol, String, u16, String) {
        (
            self.protocol,
            self.host.trim().to_ascii_lowercase(),
            self.port,
            self.username.trim().to_ascii_lowercase(),
        )
    }

    pub fn validate(&self) -> crate::Result<()> {
        if self.host.trim().is_empty() {
            return Err(crate::Error::Validation(format!("session '{}' has no host", self.name)));
        }
        if self.host.chars().any(|c| c.is_whitespace() || c.is_control()) {
            return Err(crate::Error::Validation(format!("invalid host '{}'", self.host)));
        }
        if self.protocol == Protocol::Serial {
            return self.serial.validate();
        }
        if self.port == 0 {
            return Err(crate::Error::Validation("port must be 1-65535".into()));
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Macro {
    pub id: String,
    pub name: String,
    /// `None` = shown for every OS profile.
    pub os_profile: Option<OsProfile>,
    pub command: String,
    pub send_enter: bool,
    pub order: i64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Workspace {
    pub version: u32,
    pub folders: Vec<Folder>,
    pub sessions: Vec<Session>,
    pub macros: Vec<Macro>,
}

impl Default for Workspace {
    fn default() -> Self {
        Workspace { version: 1, folders: vec![], sessions: vec![], macros: vec![] }
    }
}

impl Workspace {
    /// The session's own credential, else the nearest ancestor folder's default credential.
    pub fn effective_credential_id(&self, s: &Session) -> Option<String> {
        if s.credential_id.is_some() {
            return s.credential_id.clone();
        }
        let mut cur = s.folder_id.clone();
        for _ in 0..64 {
            let id = cur?;
            let f = self.folders.iter().find(|f| f.id == id)?;
            if f.default_credential_id.is_some() {
                return f.default_credential_id.clone();
            }
            cur = f.parent_id.clone();
        }
        None
    }

    pub fn folder_path(&self, folder_id: Option<&str>) -> Vec<String> {
        let mut out = Vec::new();
        let mut cur = folder_id.map(str::to_owned);
        let mut guard = 0;
        while let Some(id) = cur {
            guard += 1;
            if guard > 64 {
                break; // cycle protection
            }
            match self.folders.iter().find(|f| f.id == id) {
                Some(f) => {
                    out.push(f.name.clone());
                    cur = f.parent_id.clone();
                }
                None => break,
            }
        }
        out.reverse();
        out
    }

    /// Return the id of the folder at `path`, creating missing folders.
    pub fn ensure_folder_path(&mut self, path: &[String]) -> Option<String> {
        let mut parent: Option<String> = None;
        for name in path.iter().map(|s| s.trim()).filter(|s| !s.is_empty()) {
            let existing = self
                .folders
                .iter()
                .find(|f| f.parent_id == parent && f.name.eq_ignore_ascii_case(name))
                .map(|f| f.id.clone());
            let id = match existing {
                Some(id) => id,
                None => {
                    let order = self.folders.iter().filter(|f| f.parent_id == parent).count() as i64;
                    let f = Folder { id: crate::new_id(), name: name.to_owned(), parent_id: parent.clone(), order, ..Default::default() };
                    let id = f.id.clone();
                    self.folders.push(f);
                    id
                }
            };
            parent = Some(id);
        }
        parent
    }
}

/// A reusable (or host-private) credential. Never sent to the UI as-is.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Credential {
    pub id: String,
    pub name: String,
    pub username: String,
    pub password: Option<Secret>,
    /// OpenSSH / PEM private key text.
    pub private_key: Option<Secret>,
    pub passphrase: Option<Secret>,
    /// Optional `enable` secret for Cisco-like devices.
    pub enable_password: Option<Secret>,
    /// `true` = Credential Profile shared by many hosts; `false` = host-private.
    pub shared: bool,
    pub notes: String,
}

impl Credential {
    pub fn meta(&self) -> CredentialMeta {
        CredentialMeta {
            id: self.id.clone(),
            name: self.name.clone(),
            username: self.username.clone(),
            has_password: self.password.as_ref().is_some_and(|s| !s.is_empty()),
            has_private_key: self.private_key.as_ref().is_some_and(|s| !s.is_empty()),
            has_passphrase: self.passphrase.as_ref().is_some_and(|s| !s.is_empty()),
            has_enable_password: self.enable_password.as_ref().is_some_and(|s| !s.is_empty()),
            shared: self.shared,
            notes: self.notes.clone(),
        }
    }

    /// All non-empty secret strings (used to seed transcript redaction).
    pub fn secrets(&self) -> Vec<String> {
        [&self.password, &self.passphrase, &self.enable_password]
            .into_iter()
            .flatten()
            .filter(|s| !s.is_empty())
            .map(|s| s.expose().to_owned())
            .collect()
    }
}

/// Secret-free view of a credential for the UI.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialMeta {
    pub id: String,
    pub name: String,
    pub username: String,
    pub has_password: bool,
    pub has_private_key: bool,
    pub has_passphrase: bool,
    pub has_enable_password: bool,
    pub shared: bool,
    pub notes: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_shape_is_camel_case_and_tolerant() {
        let j = r#"{"id":"a","host":"10.0.0.1","deviceType":"core","osProfile":"cisco_nxos","unknownField":1}"#;
        let s: Session = serde_json::from_str(j).unwrap();
        assert_eq!(s.device_type, DeviceType::Core);
        assert_eq!(s.os_profile, OsProfile::CiscoNxos);
        assert_eq!(s.port, 22);
        let out = serde_json::to_string(&s).unwrap();
        assert!(out.contains("\"legacyAlgorithms\":false"));
    }

    #[test]
    fn folder_paths() {
        let mut ws = Workspace::default();
        let a = ws.ensure_folder_path(&["DC".into(), "Core".into()]).unwrap();
        let b = ws.ensure_folder_path(&["dc".into(), "core".into()]).unwrap();
        assert_eq!(a, b, "case-insensitive reuse");
        assert_eq!(ws.folders.len(), 2);
        assert_eq!(ws.folder_path(Some(&a)), vec!["DC", "Core"]);
        assert_eq!(ws.ensure_folder_path(&[]), None);
    }

    #[test]
    fn guesses() {
        assert_eq!(DeviceType::guess("CORE-SW-01", Protocol::Ssh), DeviceType::Core);
        assert_eq!(DeviceType::guess("fw-edge", Protocol::Ssh), DeviceType::RouterFirewall);
        assert_eq!(DeviceType::guess("asw-floor3", Protocol::Telnet), DeviceType::Access);
        assert_eq!(DeviceType::guess("web01", Protocol::Ssh), DeviceType::LinuxServer);
        assert_eq!(DeviceType::guess("thing", Protocol::Telnet), DeviceType::Other);
    }

    #[test]
    fn credential_meta_hides_secrets() {
        let c = Credential { id: "1".into(), password: Some("x".into()), ..Default::default() };
        let m = serde_json::to_string(&c.meta()).unwrap();
        assert!(!m.contains("\"x\""));
        assert!(c.meta().has_password);
        assert_eq!(c.secrets(), vec!["x".to_string()]);
    }

    #[test]
    fn ssh_profile_migrates_from_legacy_flag() {
        let s: Session = serde_json::from_str(r#"{"id":"a","host":"h","legacyAlgorithms":true}"#).unwrap();
        assert_eq!(s.effective_ssh_profile(), SshProfile::Compatible);
        let s: Session = serde_json::from_str(r#"{"id":"a","host":"h"}"#).unwrap();
        assert_eq!(s.effective_ssh_profile(), SshProfile::Modern);
        let s: Session = serde_json::from_str(r#"{"id":"a","host":"h","legacyAlgorithms":true,"sshProfile":"legacy"}"#).unwrap();
        assert_eq!(s.effective_ssh_profile(), SshProfile::Legacy);
        assert_eq!(s.last_connected_at, 0);
    }

    #[test]
    fn folder_default_credential_is_inherited() {
        let mut ws = Workspace::default();
        let dc = ws.ensure_folder_path(&["DC".into()]).unwrap();
        let core = ws.ensure_folder_path(&["DC".into(), "Core".into()]).unwrap();
        ws.folders.iter_mut().find(|f| f.id == dc).unwrap().default_credential_id = Some("net".into());
        let mut s = Session { host: "h".into(), folder_id: Some(core.clone()), ..Default::default() };
        assert_eq!(ws.effective_credential_id(&s).as_deref(), Some("net"), "inherited from grand-parent");
        ws.folders.iter_mut().find(|f| f.id == core).unwrap().default_credential_id = Some("core".into());
        assert_eq!(ws.effective_credential_id(&s).as_deref(), Some("core"), "nearest folder wins");
        s.credential_id = Some("own".into());
        assert_eq!(ws.effective_credential_id(&s).as_deref(), Some("own"), "session's own wins");
        s.credential_id = None;
        s.folder_id = None;
        assert_eq!(ws.effective_credential_id(&s), None);
    }

    #[test]
    fn serial_sessions_and_new_fields() {
        // Older vault JSON (no autoEnable / serial) gets safe defaults.
        let s: Session = serde_json::from_str(r#"{"id":"a","host":"10.0.0.1"}"#).unwrap();
        assert!(s.auto_enable);
        assert_eq!(s.serial.baud_rate, 9600);
        let mut c = Session { host: "COM3".into(), protocol: Protocol::Serial, port: 0, ..Default::default() };
        assert!(c.validate().is_ok(), "serial needs no TCP port");
        c.serial.baud_rate = 7;
        assert!(c.validate().is_err());
        assert_eq!(Protocol::parse("Serial"), Some(Protocol::Serial));
        assert!(OsProfile::CiscoIos.supports_enable() && !OsProfile::Mikrotik.supports_enable());
        assert_eq!(OsProfile::Mikrotik.config_command(), Some("/export"));
    }

    #[test]
    fn session_validation() {
        let mut s = Session { host: "10.1.1.1".into(), ..Default::default() };
        assert!(s.validate().is_ok());
        s.host = "bad host".into();
        assert!(s.validate().is_err());
        s.host = "".into();
        assert!(s.validate().is_err());
    }
}
