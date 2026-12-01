// Typed bridge to the Rust backend. In a plain browser (`npm run dev` without
// Tauri) a mock backend is used so the UI can be developed and previewed.
import type {
  BackupSummary,
  BulkEvent,
  ConfigMeta,
  ConfigVersion,
  DiffLine,
  PortInfo,
  CredentialInput,
  CredentialMeta,
  ImportKind,
  ImportPreview,
  KnownHost,
  MergeMode,
  Settings,
  SftpEntry,
  TermEvent,
  UpdateInfo,
  VaultStatus,
  Workspace,
} from "../types";
import { createMockBackend } from "./mockBackend";

export type Unlisten = () => void;
export type BackendEvent =
  | "hostkey-prompt"
  | "auth-prompt"
  | "vault-locked"
  | "sftp-progress"
  | "config-backup-finished"
  | "attach-tab"
  | "close-popout"
  | "update-progress";

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface Backend {
  readonly isMock: boolean;
  vaultStatus(): Promise<VaultStatus>;
  vaultCreate(master: string): Promise<void>;
  vaultUnlock(master: string): Promise<void>;
  vaultUnlockKeychain(): Promise<void>;
  vaultLock(): Promise<void>;
  vaultChangePassword(oldPw: string, newPw: string): Promise<void>;
  settingsGet(): Promise<Settings>;
  settingsSet(settings: Settings): Promise<void>;
  touchActivity(): Promise<void>;
  workspaceGet(): Promise<Workspace>;
  workspaceSave(workspace: Workspace): Promise<void>;
  credentialsList(): Promise<CredentialMeta[]>;
  credentialSave(input: CredentialInput): Promise<CredentialMeta>;
  credentialDelete(id: string): Promise<boolean>;
  credentialCopySecret(id: string, field: "password" | "passphrase" | "enablePassword" | "username"): Promise<void>;
  knownHostsList(): Promise<KnownHost[]>;
  knownHostsRemove(host: string, port: number): Promise<boolean>;
  exportBackup(path: string, password: string, includeSecrets: boolean, includeKnownHosts: boolean): Promise<void>;
  exportPlain(path: string, format: "json" | "csv"): Promise<void>;
  importPreview(
    path: string,
    kind: ImportKind | null,
    password: string | null,
    mode: MergeMode,
  ): Promise<{ token: string; kind: ImportKind; preview: ImportPreview }>;
  importApply(token: string, mode: MergeMode): Promise<ImportPreview>;
  importDiscard(token: string): Promise<void>;
  defaultSshConfigPath(): Promise<string | null>;
  terminalOpen(sessionId: string, cols: number, rows: number, onEvent: (e: TermEvent) => void, overrideUsername?: string): Promise<string>;
  terminalAttach(connId: string, cols: number, rows: number, onEvent: (e: TermEvent) => void): Promise<string>;
  terminalWrite(connId: string, data: string): Promise<void>;
  terminalBroadcast(connIds: string[], data: string): Promise<void>;
  terminalResize(connId: string, cols: number, rows: number): Promise<void>;
  terminalClose(connId: string): Promise<void>;
  promptRespond(id: string, answer: { accept: boolean; values: string[] }): Promise<boolean>;
  transcriptStart(connId: string, path?: string): Promise<{ path: string }>;
  transcriptStop(connId: string): Promise<boolean>;
  probeHosts(targets: { id: string; host: string; port: number }[]): Promise<Record<string, boolean>>;
  pingHost(host: string): Promise<{ success: boolean; output: string }>;
  sftpList(connId: string, path: string): Promise<{ path: string; entries: SftpEntry[] }>;
  sftpDownload(connId: string, remote: string, local: string): Promise<string>;
  sftpUpload(connId: string, local: string, remoteDir: string): Promise<string>;
  sftpMkdir(connId: string, path: string): Promise<void>;
  sftpRemove(connId: string, path: string, isDir: boolean): Promise<void>;
  sftpRename(connId: string, from: string, to: string): Promise<void>;
  bulkRun(sessionIds: string[], commands: string[], timeoutSecs: number, onEvent: (e: BulkEvent) => void): Promise<void>;
  configBackupRun(sessionIds: string[], onEvent: (e: BulkEvent) => void): Promise<BackupSummary>;
  configBackupList(): Promise<ConfigMeta[]>;
  configBackupGet(id: string): Promise<ConfigVersion>;
  configBackupDiff(oldId: string, newId: string): Promise<DiffLine[]>;
  configBackupDelete(id: string): Promise<boolean>;
  serialPortsList(): Promise<PortInfo[]>;
  saveTextFile(path: string, content: string): Promise<void>;
  on<T = unknown>(event: BackendEvent, cb: (payload: T) => void): Promise<Unlisten>;
  pickOpenFile(title: string, filters?: FileFilter[]): Promise<string | null>;
  pickSaveFile(title: string, defaultPath: string, filters?: FileFilter[]): Promise<string | null>;
  pickDirectory(title: string): Promise<string | null>;
  confirm(message: string, title?: string): Promise<boolean>;
  setFullscreen(on: boolean): Promise<void>;
  isFullscreen(): Promise<boolean>;
  minimizeWindow(label?: string): Promise<void>;
  toggleMaximizeWindow(label?: string): Promise<boolean>;
  isWindowMaximized(label?: string): Promise<boolean>;
  detachWindow(sessionId: string, title: string, connId?: string | null, x?: number, y?: number, width?: number, height?: number): Promise<void>;
  closeCurrentWindow(): Promise<void>;
  checkTabBarDock(label: string): Promise<boolean>;
  emitEvent<T = unknown>(event: string, payload: T): Promise<void>;
  updateCheck(): Promise<UpdateInfo>;
  updateInstall(assetUrl: string, assetName: string, checksumsUrl?: string | null): Promise<string>;
}

export interface BackendError {
  code: string;
  message: string;
}

export function errorMessage(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as BackendError).message);
  return String(e);
}

export function errorCode(e: unknown): string | undefined {
  if (e && typeof e === "object" && "code" in e) return String((e as BackendError).code);
  return undefined;
}

function createTauriBackend(): Backend {
  // Lazy imports keep the browser/mock build free of Tauri-only side effects.
  const core = () => import("@tauri-apps/api/core");
  const call = async <T>(cmd: string, args?: Record<string, unknown>): Promise<T> => (await core()).invoke<T>(cmd, args);

  return {
    isMock: false,
    vaultStatus: () => call("vault_status"),
    vaultCreate: (master) => call("vault_create", { master }),
    vaultUnlock: (master) => call("vault_unlock", { master }),
    vaultUnlockKeychain: () => call("vault_unlock_keychain"),
    vaultLock: () => call("vault_lock"),
    vaultChangePassword: (oldPw, newPw) => call("vault_change_password", { old: oldPw, new: newPw }),
    settingsGet: () => call("settings_get"),
    settingsSet: (settings) => call("settings_set", { settings }),
    touchActivity: () => call("touch_activity"),
    workspaceGet: () => call("workspace_get"),
    workspaceSave: (workspace) => call("workspace_save", { workspace }),
    credentialsList: () => call("credentials_list"),
    credentialSave: (input) => call("credential_save", { input }),
    credentialDelete: (id) => call("credential_delete", { id }),
    credentialCopySecret: (id, field) => call("credential_copy_secret", { id, field }),
    knownHostsList: () => call("known_hosts_list"),
    knownHostsRemove: (host, port) => call("known_hosts_remove", { host, port }),
    exportBackup: (path, password, includeSecrets, includeKnownHosts) =>
      call("export_backup", { path, password, includeSecrets, includeKnownHosts }),
    exportPlain: (path, format) => call("export_plain", { path, format }),
    importPreview: (path, kind, password, mode) => call("import_preview", { path, kind, password, mode }),
    importApply: (token, mode) => call("import_apply", { token, mode }),
    importDiscard: (token) => call("import_discard", { token }),
    defaultSshConfigPath: () => call("default_ssh_config_path"),
    terminalOpen: async (sessionId, cols, rows, onEvent, overrideUsername) => {
      const { Channel } = await core();
      const channel = new Channel<TermEvent>();
      channel.onmessage = onEvent;
      return call("terminal_open", { sessionId, cols, rows, onEvent: channel, overrideUsername: overrideUsername ?? null });
    },
    terminalAttach: async (connId, cols, rows, onEvent) => {
      const { Channel } = await core();
      const channel = new Channel<TermEvent>();
      channel.onmessage = onEvent;
      return call("terminal_attach", { connId, cols, rows, onEvent: channel });
    },
    terminalWrite: (connId, data) => call("terminal_write", { connId, data }),
    terminalBroadcast: (connIds, data) => call("terminal_broadcast", { connIds, data }),
    terminalResize: (connId, cols, rows) => call("terminal_resize", { connId, cols, rows }),
    terminalClose: (connId) => call("terminal_close", { connId }),
    promptRespond: (id, answer) => call("prompt_respond", { id, answer }),
    transcriptStart: (connId, path) => call("transcript_start", { connId, path: path ?? null }),
    transcriptStop: (connId) => call("transcript_stop", { connId }),
    probeHosts: (targets) => call("probe_hosts", { targets }),
    pingHost: (host) => call("ping_host", { host }),
    sftpList: (connId, path) => call("sftp_list", { connId, path }),
    sftpDownload: (connId, remote, local) => call("sftp_download", { connId, remote, local }),
    sftpUpload: (connId, local, remoteDir) => call("sftp_upload", { connId, local, remoteDir }),
    sftpMkdir: (connId, path) => call("sftp_mkdir", { connId, path }),
    sftpRemove: (connId, path, isDir) => call("sftp_remove", { connId, path, isDir }),
    sftpRename: (connId, from, to) => call("sftp_rename", { connId, from, to }),
    bulkRun: async (sessionIds, commands, timeoutSecs, onEvent) => {
      const { Channel } = await core();
      const ch = new Channel<BulkEvent>();
      ch.onmessage = onEvent;
      return call("bulk_run", { sessionIds, commands, timeoutSecs, onEvent: ch });
    },
    configBackupRun: async (sessionIds, onEvent) => {
      const { Channel } = await core();
      const ch = new Channel<BulkEvent>();
      ch.onmessage = onEvent;
      return call("config_backup_run", { sessionIds, onEvent: ch });
    },
    configBackupList: () => call("config_backup_list"),
    configBackupGet: (id) => call("config_backup_get", { id }),
    configBackupDiff: (oldId, newId) => call("config_backup_diff", { oldId, newId }),
    configBackupDelete: (id) => call("config_backup_delete", { id }),
    serialPortsList: () => call("serial_ports_list"),
    saveTextFile: (path, content) => call("save_text_file", { path, content }),
    on: async (event, cb) => {
      const { listen } = await import("@tauri-apps/api/event");
      return listen(event, (e) => cb(e.payload as never));
    },
    pickOpenFile: async (title, filters) => {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const r = await open({ title, multiple: false, directory: false, filters });
      return typeof r === "string" ? r : null;
    },
    pickSaveFile: async (title, defaultPath, filters) => {
      const { save } = await import("@tauri-apps/plugin-dialog");
      return (await save({ title, defaultPath, filters })) ?? null;
    },
    pickDirectory: async (title) => {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const r = await open({ title, directory: true, multiple: false });
      return typeof r === "string" ? r : null;
    },
    confirm: async (message, title = "NexTerm") => {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      return ask(message, { title, kind: "warning" });
    },
    setFullscreen: async (on) => {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().setFullscreen(on);
    },
    isFullscreen: async () => {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      return getCurrentWindow().isFullscreen();
    },
    minimizeWindow: (label) => call("window_minimize", { label }),
    toggleMaximizeWindow: (label) => call("window_toggle_maximize", { label }),
    isWindowMaximized: (label) => call("window_is_maximized", { label }),
    detachWindow: (sessionId, title, connId, x, y, width, height) => call("detach_window", { sessionId, title, connId, x, y, width, height }),
    closeCurrentWindow: async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const label = getCurrentWindow().label;
        await call("close_window", { label });
      } catch {
        try {
          const { getCurrentWindow } = await import("@tauri-apps/api/window");
          await getCurrentWindow().destroy();
        } catch {
          window.close();
        }
      }
    },
    checkTabBarDock: (label) => call("check_tabbar_dock", { label }),
    emitEvent: async (event, payload) => {
      const { emit } = await import("@tauri-apps/api/event");
      await emit(event, payload);
    },
    updateCheck: () => call("update_check"),
    updateInstall: (assetUrl, assetName, checksumsUrl = null) =>
      call("update_install", { assetUrl, assetName, checksumsUrl }),
  };
}

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const api: Backend = isTauri ? createTauriBackend() : createMockBackend();
