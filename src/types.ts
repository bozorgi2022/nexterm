// Mirrors crates/pulseterm-core/src/model.rs (camelCase JSON).

export type Protocol = "ssh" | "telnet" | "serial";

export interface SerialConfig {
  baudRate: number;
  dataBits: number;
  parity: "none" | "odd" | "even";
  stopBits: number;
  flowControl: "none" | "software" | "hardware";
}

export const DEFAULT_SERIAL: SerialConfig = { baudRate: 9600, dataBits: 8, parity: "none", stopBits: 1, flowControl: "none" };
export type DeviceType =
  | "linux_server"
  | "core"
  | "distribution"
  | "access"
  | "industrial"
  | "router_firewall"
  | "mikrotik"
  | "other";
export type OsProfile = "linux" | "cisco_ios" | "cisco_nxos" | "kt_nos" | "mikrotik" | "generic";
export type AuthMethod = "password" | "public_key" | "keyboard_interactive" | "pty_interactive";

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  order: number;
  /** Credential inherited by sessions in this folder that have none of their own. */
  defaultCredentialId?: string | null;
  color?: string | null;
}

export type SshProfile = "modern" | "compatible" | "legacy";

export const SSH_PROFILE_LABELS: Record<SshProfile, string> = {
  modern: "Modern only (OpenSSH 8/9+)",
  compatible: "Compatible — modern first, legacy fallback",
  legacy: "Legacy first — old switches / routers",
};

export interface Session {
  id: string;
  name: string;
  host: string;
  port: number;
  protocol: Protocol;
  deviceType: DeviceType;
  osProfile: OsProfile;
  description: string;
  unit: string;
  floor: string;
  role: string;
  tags: string[];
  folderId: string | null;
  order: number;
  username: string;
  authMethod: AuthMethod;
  credentialId: string | null;
  jumpHostId: string | null;
  legacyAlgorithms: boolean;
  sftpEnabled: boolean;
  keepaliveSecs: number;
  autoEnable: boolean;
  serial: SerialConfig;
  /** null = derived from legacyAlgorithms (older vaults). */
  sshProfile?: SshProfile | null;
  /** Unix seconds of the last successful connection (0 = never). */
  lastConnectedAt?: number;
}

export function effectiveSshProfile(s: Pick<Session, "sshProfile" | "legacyAlgorithms">): SshProfile {
  return s.sshProfile ?? (s.legacyAlgorithms ? "compatible" : "modern");
}

export interface Macro {
  id: string;
  name: string;
  osProfile: OsProfile | null;
  command: string;
  sendEnter: boolean;
  order: number;
}

export interface Workspace {
  version: number;
  folders: Folder[];
  sessions: Session[];
  macros: Macro[];
}

export interface CredentialMeta {
  id: string;
  name: string;
  username: string;
  hasPassword: boolean;
  hasPrivateKey: boolean;
  hasPassphrase: boolean;
  hasEnablePassword: boolean;
  shared: boolean;
  notes: string;
}

export interface CredentialInput {
  id: string;
  name: string;
  username: string;
  password?: string;
  privateKey?: string;
  privateKeyPath?: string;
  passphrase?: string;
  enablePassword?: string;
  shared: boolean;
  notes: string;
  clear?: string[];
}

export interface KnownHost {
  host: string;
  port: number;
  algorithm: string;
  fingerprint: string;
  addedAt: number;
  lastSeen: number;
}

export interface VaultStatus {
  exists: boolean;
  unlocked: boolean;
  keychainEnabled: boolean;
}

export interface SyntaxColors {
  errors: string;
  down: string;
  notconnect: string;
  disabled: string;
  warnings: string;
  up: string;
  interfaces: string;
  ipAddresses: string;
  macAddresses: string;
  keywords: string;
}

export type UiLayoutId =
  | "nexterm"
  | "mobaxterm"
  | "termius"
  | "securecrt"
  | "bento-arc"
  | "noc-deck";

export interface Settings {
  autoLockMinutes: number;
  keychainEnabled: boolean;
  clipboardClearSecs: number;
  highlightEnabled: boolean;
  syntaxColors?: SyntaxColors;
  autoCloseOnExit: boolean;
  fontSize: number;
  watermarkEnabled: boolean;
  transcriptDir: string | null;
  probeIntervalSecs: number;
  dangerGuard: "multiexec" | "always" | "off";
  backupIntervalHours: number;
  backupKeep: number;
  language: "fa" | "en";
  uiLayout?: UiLayoutId;
  theme?: string;
  twoFactorEnabled?: boolean;
  twoFactorSecret?: string | null;
  fontFa?: string;
  fontSizeFa?: number;
  fontEn?: string;
  fontSizeEn?: number;
  terminalFont?: string;
  autoUpdateEnabled?: boolean;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  available: boolean;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  htmlUrl: string;
  assetName: string | null;
  assetUrl: string | null;
  assetSize: number;
  checksumsUrl: string | null;
}

export interface UpdateProgress {
  stage: "downloading" | "verifying" | "installing" | "restarting" | "done" | "error";
  downloaded: number;
  total: number;
  percent: number;
  message: string;
}

export interface CommandOutput {
  command: string;
  output: string;
}

export interface ConfigMeta {
  id: string;
  sessionId: string;
  takenAt: number;
  command: string;
  hash: string;
  lines: number;
  bytes: number;
  added: number;
  removed: number;
}

export interface ConfigVersion {
  meta: ConfigMeta;
  text: string;
}

export interface DiffLine {
  kind: "same" | "added" | "removed";
  text: string;
  oldNo: number | null;
  newNo: number | null;
}

export interface BulkEvent {
  sessionId: string;
  status: "running" | "ok" | "error" | "changed" | "unchanged";
  results: CommandOutput[];
  warnings: string[];
  error: string | null;
  durationMs: number;
  meta: ConfigMeta | null;
}

export interface BackupSummary {
  changed: number;
  unchanged: number;
  failed: number;
}

export interface PortInfo {
  name: string;
  description: string;
}

export type TermEvent =
  | { type: "status"; state: "connecting" | "authenticating" | "connected" | "error"; message: string }
  | { type: "data"; data: string }
  | { type: "telemetry"; data: string }
  | { type: "closed"; reason: string; clean: boolean; exitStatus: number | null };

export type HostKeyCheck =
  | { status: "unknown" }
  | { status: "changed"; oldAlgorithm: string; oldFingerprint: string };

export interface HostKeyPrompt {
  kind: "hostkey";
  id: string;
  host: string;
  port: number;
  algorithm: string;
  fingerprint: string;
  check: HostKeyCheck;
  /** OpenSSH-style visual fingerprint (ssh-keygen -lv). */
  randomart?: string;
}

export interface AuthPrompt {
  kind: "auth";
  id: string;
  connId: string;
  title: string;
  instructions: string;
  prompts: { prompt: string; echo: boolean }[];
}

export type PendingPrompt = HostKeyPrompt | AuthPrompt;

export type ImportKind = "pulseterm_backup" | "mobaxterm" | "ssh_config" | "putty" | "csv" | "json";
export type MergeMode = "merge" | "replace";

export interface ImportPreview {
  source: string;
  newFolders: number;
  newSessions: number;
  updatedSessions: number;
  unchangedSessions: number;
  removedSessions: number;
  newMacros: number;
  newCredentials: number;
  updatedCredentials: number;
  items: { name: string; host: string; folder: string; action: "new" | "update" | "unchanged" }[];
  warnings: string[];
}

export interface SftpEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  mtime: number;
  permissions: string;
}

export interface SftpProgress {
  transferId: string;
  connId: string;
  name: string;
  direction: "upload" | "download";
  done: number;
  total: number;
  finished: boolean;
  error: string | null;
}

export type Layout = "single" | "vsplit" | "hsplit" | "grid";

export type TabStatus = "connecting" | "authenticating" | "connected" | "error" | "closed";

export interface Tab {
  id: string;
  sessionId: string;
  title: string;
  connId: string | null;
  status: TabStatus;
  statusMessage: string;
  detectedOs?: OsProfile | "windows" | null;
  excluded: boolean;
  logging: string | null;
  sftpOpen: boolean;
  /** Incremented to force a reconnect. */
  generation: number;
  color?: string | null;
  customUsername?: string | null;
}

export const DEVICE_LABELS: Record<DeviceType, string> = {
  linux_server: "Linux Server",
  core: "Core",
  distribution: "Distribution",
  access: "Access",
  industrial: "Industrial",
  router_firewall: "Router / Firewall",
  mikrotik: "MikroTik",
  other: "Other",
};

export const OS_LABELS: Record<OsProfile, string> = {
  linux: "Linux",
  cisco_ios: "Cisco IOS",
  cisco_nxos: "Cisco NX-OS",
  kt_nos: "SAE KT-NOS",
  mikrotik: "MikroTik RouterOS",
  generic: "Generic",
};

export const AUTH_LABELS: Record<AuthMethod, string> = {
  password: "Password",
  public_key: "SSH private key",
  keyboard_interactive: "Keyboard-interactive",
  pty_interactive: "PTY interactive (in-shell login)",
};
