import { create } from "zustand";
import { guardApplies, scanInput } from "../lib/guard";
import { api, errorMessage } from "../lib/ipc";
import { expandMacro, mergeMissingDefaultMacros } from "../lib/macros";
import type { Category, StatusFilter } from "../lib/search";
import type { SelectionState } from "../lib/selection";
import { termRegistry } from "../lib/termRegistry";
import { telemetry } from "../lib/telemetry";
import { getLayoutDef } from "../lib/layouts";
import { applyTheme, getTheme } from "../lib/themes";
import { applyTypography } from "../lib/fonts";
import type {
  CredentialMeta,
  Folder,
  Layout,
  Macro,
  OsProfile,
  PendingPrompt,
  Session,
  Settings,
  SftpProgress,
  Tab,
  TabStatus,
  VaultStatus,
  Workspace,
} from "../types";

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

export interface Toast {
  id: string;
  kind: "info" | "success" | "error";
  text: string;
}

export interface Dialogs {
  sessionEditor: { session: Session | null; folderId: string | null } | null;
  batchSessionEditor: { sessionIds: string[] } | null;
  folderEditor: { folder: Folder | null; parentId: string | null } | null;
  credentials: boolean;
  importExport: "import" | "export" | null;
  knownHosts: boolean;
  settings: boolean;
  macros: boolean;
  /** Session ids to run commands on. */
  bulkRun: string[] | null;
  /** Session ids pre-selected in the backups dialog (empty = all). */
  configBackups: string[] | null;
  syntaxColors: boolean;
  about: boolean;
}

const NO_DIALOGS: Dialogs = {
  sessionEditor: null,
  batchSessionEditor: null,
  folderEditor: null,
  credentials: false,
  importExport: null,
  knownHosts: false,
  settings: false,
  macros: false,
  bulkRun: null,
  configBackups: null,
  syntaxColors: false,
  about: false,
};

/** Input held back by the dangerous-command guard, waiting for confirmation. */
export interface GuardPending {
  line: string;
  label: string;
  /** Tab ids that would receive the held input. */
  targets: string[];
  rest: string;
}

export const DEFAULT_SETTINGS: Settings = {
  autoLockMinutes: 15,
  keychainEnabled: false,
  clipboardClearSecs: 20,
  highlightEnabled: true,
  autoCloseOnExit: true,
  fontSize: 14,
  watermarkEnabled: true,
  transcriptDir: null,
  probeIntervalSecs: 60,
  dangerGuard: "multiexec",
  backupIntervalHours: 0,
  backupKeep: 30,
  language: "fa",
  uiLayout: "nexterm",
  theme: "navy",
  twoFactorEnabled: false,
  twoFactorSecret: null,
  fontFa: "Vazirmatn",
  fontSizeFa: 13,
  fontEn: "Inter",
  fontSizeEn: 13,
  terminalFont: "JetBrains Mono",
};

export const paneCount = (l: Layout) => (l === "single" ? 1 : l === "grid" ? 4 : 2);

interface AppStore {
  vault: VaultStatus | null;
  settings: Settings;
  workspace: Workspace;
  credentials: CredentialMeta[];
  tabs: Tab[];
  activeTabId: string | null;
  layout: Layout;
  panes: (string | null)[];
  focusedPane: number;
  multiExec: boolean;
  selection: SelectionState;
  expanded: Set<string>;
  editMode: boolean;
  search: string;
  category: Category;
  statusFilter: StatusFilter;
  online: Record<string, boolean>;
  detectedOs: Record<string, OsProfile | "windows">;
  dialogs: Dialogs;
  prompts: PendingPrompt[];
  toasts: Toast[];
  transfers: Record<string, SftpProgress>;
  guard: GuardPending | null;

  refreshVault(): Promise<void>;
  loadAll(): Promise<void>;
  saveWorkspace(ws: Workspace): Promise<void>;
  refreshCredentials(): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  toast(kind: Toast["kind"], text: string): void;
  dismissToast(id: string): void;
  openDialog<K extends keyof Dialogs>(key: K, value: Dialogs[K]): void;
  closeDialog(key: keyof Dialogs): void;

  openSessions(ids: string[], existingConnId?: string, customUsername?: string): void;
  activateTab(id: string): void;
  nextTab(): void;
  prevTab(): void;
  closeTab(id: string, preserveConn?: boolean): void;
  closeAllTabs(): void;
  closeOtherTabs(tabId: string): void;
  reorderTabs(fromIndex: number, toIndex: number): void;
  updateTab(id: string, patch: Partial<Tab>): void;
  setTabStatus(id: string, status: TabStatus, message: string): void;
  reconnectTab(id: string): void;
  setLayout(l: Layout): void;
  focusPane(i: number): void;
  setMultiExec(on: boolean): void;
  toggleExcluded(tabId: string): void;
  sendToTerminals(data: string, tabId?: string | null): void;
  runMacro(m: Macro, tabId?: string | null): void;
  confirmGuard(): void;
  cancelGuard(): void;
  /** Record a successful connection (feeds "Recent sessions"). */
  markConnected(sessionId: string): void;

  setSelection(s: SelectionState): void;
  toggleFolder(id: string, open?: boolean): void;
  setExpanded(ids: Set<string>): void;
  setEditMode(on: boolean): void;
  setSearch(q: string): void;
  setCategory(c: Category): void;
  setStatusFilter(f: StatusFilter): void;
  setOnline(map: Record<string, boolean>): void;
  setDetectedOs(sessionId: string, os: OsProfile | "windows"): void;

  pushPrompt(p: PendingPrompt): void;
  resolvePrompt(id: string, accept: boolean, values?: string[], applyToAllRemaining?: boolean): Promise<void>;
  setTransfer(p: SftpProgress): void;
}

/** Send input to tabs (by id), keeping each tab's exit/line tracker in sync. */
function deliver(tabIds: string[], data: string) {
  const tabs = useApp.getState().tabs.filter((t) => tabIds.includes(t.id) && t.connId);
  tabs.forEach((t) => {
    termRegistry.get(t.id)?.detector.feed(data);
    telemetry.recordTx(t.id, data.length);
  });
  if (tabs.length === 1) void api.terminalWrite(tabs[0].connId!, data).catch(() => {});
  else if (tabs.length > 1) void api.terminalBroadcast(tabs.map((t) => t.connId!), data);
}

/** Tabs shown in the panes for the current layout (null = empty pane). */
export function visiblePanes(s: Pick<AppStore, "layout" | "panes" | "tabs" | "activeTabId">): (string | null)[] {
  const n = paneCount(s.layout);
  if (n === 1) return [s.activeTabId];
  const ids = new Set(s.tabs.map((t) => t.id));
  const out = s.panes.slice(0, n).map((p) => (p && ids.has(p) ? p : null));
  const shown = new Set(out.filter(Boolean));
  const rest = s.tabs.map((t) => t.id).filter((id) => !shown.has(id));
  for (let i = 0; i < n; i++) if (!out[i]) out[i] = rest.shift() ?? null;
  return out;
}

export const useApp = create<AppStore>((set, get) => ({
  vault: null,
  settings: DEFAULT_SETTINGS,
  workspace: { version: 1, folders: [], sessions: [], macros: [] },
  credentials: [],
  tabs: [],
  activeTabId: null,
  layout: "single",
  panes: [null, null, null, null],
  focusedPane: 0,
  multiExec: false,
  selection: { selected: new Set(), anchor: null },
  expanded: new Set(),
  editMode: false,
  search: "",
  category: "all",
  statusFilter: "all",
  online: {},
  detectedOs: {},
  dialogs: NO_DIALOGS,
  prompts: [],
  toasts: [],
  transfers: {},
  guard: null,

  async refreshVault() {
    const [vault, settings] = await Promise.all([api.vaultStatus(), api.settingsGet()]);
    set({ vault, settings });
    applyTheme(settings.theme, settings.uiLayout);
    if (vault.unlocked) await get().loadAll();
  },

  async loadAll() {
    const [workspace, credentials] = await Promise.all([api.workspaceGet(), api.credentialsList()]);
    const mergedMacros = mergeMissingDefaultMacros(workspace.macros || []);
    if (mergedMacros.length !== (workspace.macros || []).length) {
      workspace.macros = mergedMacros;
      void api.workspaceSave(workspace);
    }
    set({ workspace, credentials });
  },

  async saveWorkspace(ws) {
    const prev = get().workspace;
    set({ workspace: ws });
    try {
      await api.workspaceSave(ws);
    } catch (e) {
      set({ workspace: prev });
      get().toast("error", errorMessage(e));
    }
  },

  async refreshCredentials() {
    set({ credentials: await api.credentialsList() });
  },

  async updateSettings(patch) {
    const prev = get().settings;
    const next = { ...prev, ...patch };
    if (patch.uiLayout && !patch.theme) {
      const curTheme = getTheme(prev.theme);
      if (curTheme.layout !== patch.uiLayout) {
        next.theme = getLayoutDef(patch.uiLayout).defaultThemeId;
      }
    }
    // Optimistically update React state and CSS variables immediately
    set({ settings: next });
    if (patch.theme || patch.uiLayout) {
      applyTheme(next.theme, next.uiLayout);
    }
    applyTypography(next);
    try {
      await api.settingsSet(next);
    } catch (e) {
      set({ settings: prev });
      applyTheme(prev.theme, prev.uiLayout);
      get().toast("error", errorMessage(e));
    }
  },

  toast(kind, text) {
    const id = uid();
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }));
    setTimeout(() => get().dismissToast(id), kind === "error" ? 7000 : 3500);
  },
  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
  openDialog(key, value) {
    set((s) => ({ dialogs: { ...s.dialogs, [key]: value } }));
  },
  closeDialog(key) {
    set((s) => ({ dialogs: { ...s.dialogs, [key]: NO_DIALOGS[key] } }));
  },

  openSessions(ids, existingConnId, customUsername) {
    const { workspace, layout } = get();
    const newTabs: Tab[] = ids
      .map((id) => workspace.sessions.find((s) => s.id === id))
      .filter((s): s is Session => !!s)
      .map((s) => ({
        id: uid(),
        sessionId: s.id,
        title: customUsername ? `${customUsername}@${s.name || s.host}` : (s.name || s.host),
        connId: existingConnId ?? null,
        status: existingConnId ? "connected" : "connecting",
        statusMessage: existingConnId ? "attached" : "",
        excluded: false,
        logging: null,
        sftpOpen: false,
        generation: 0,
        customUsername: customUsername ?? null,
      }));
    if (!newTabs.length) return;
    set((s) => {
      const n = paneCount(layout);
      // Fill empty panes with the new tabs; if none is empty, replace the focused pane.
      const panes = visiblePanes(s);
      let k = 0;
      for (let i = 0; i < n && k < newTabs.length; i++) if (!panes[i]) panes[i] = newTabs[k++].id;
      if (n > 1 && k === 0) panes[s.focusedPane] = newTabs[0].id;
      return {
        tabs: [...s.tabs, ...newTabs],
        panes: [...panes, null, null, null, null].slice(0, 4),
        activeTabId: newTabs[0].id,
      };
    });
  },

  activateTab(id) {
    set((s) => {
      const n = paneCount(s.layout);
      if (n === 1) return { activeTabId: id };
      const vis = visiblePanes(s);
      const at = vis.indexOf(id);
      if (at >= 0) return { activeTabId: id, focusedPane: at, panes: vis.concat(s.panes.slice(n)) };
      const panes = vis.concat(s.panes.slice(n));
      panes[s.focusedPane] = id;
      return { activeTabId: id, panes };
    });
    setTimeout(() => termRegistry.get(id)?.focus(), 0);
  },

  nextTab() {
    const { tabs, activeTabId } = get();
    if (tabs.length <= 1) return;
    const idx = tabs.findIndex((t) => t.id === activeTabId);
    const nextIdx = idx >= 0 ? (idx + 1) % tabs.length : 0;
    get().activateTab(tabs[nextIdx].id);
  },

  prevTab() {
    const { tabs, activeTabId } = get();
    if (tabs.length <= 1) return;
    const idx = tabs.findIndex((t) => t.id === activeTabId);
    const prevIdx = idx >= 0 ? (idx - 1 + tabs.length) % tabs.length : tabs.length - 1;
    get().activateTab(tabs[prevIdx].id);
  },

  closeTab(id, preserveConn = false) {
    const tab = get().tabs.find((t) => t.id === id);
    if (tab?.connId && !preserveConn) void api.terminalClose(tab.connId).catch(() => {});
    set((s) => {
      const idx = s.tabs.findIndex((t) => t.id === id);
      const tabs = s.tabs.filter((t) => t.id !== id);
      const panes = s.panes.map((p) => (p === id ? null : p));
      let activeTabId = s.activeTabId;
      if (activeTabId === id) activeTabId = tabs[Math.min(idx, tabs.length - 1)]?.id ?? null;
      return { tabs, panes, activeTabId };
    });
    const nextActive = get().activeTabId;
    if (nextActive) {
      setTimeout(() => termRegistry.get(nextActive)?.focus(), 30);
    }
  },

  closeAllTabs() {
    const { tabs } = get();
    tabs.forEach((t) => {
      if (t.connId) void api.terminalClose(t.connId).catch(() => {});
    });
    set({ tabs: [], activeTabId: null, panes: [null, null, null, null] });
  },

  closeOtherTabs(tabId) {
    const { tabs } = get();
    tabs.filter((t) => t.id !== tabId).forEach((t) => {
      if (t.connId) void api.terminalClose(t.connId).catch(() => {});
    });
    set({
      tabs: tabs.filter((t) => t.id === tabId),
      activeTabId: tabId,
      panes: [tabId, null, null, null],
    });
  },

  reorderTabs(fromIndex, toIndex) {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    set((s) => {
      const next = [...s.tabs];
      if (fromIndex >= next.length || toIndex >= next.length) return s;
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return { tabs: next };
    });
  },

  updateTab(id, patch) {
    set((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  },

  setTabStatus(id, status, message) {
    get().updateTab(id, { status, statusMessage: message });
  },

  reconnectTab(id) {
    const tab = get().tabs.find((t) => t.id === id);
    if (!tab) return;
    if (tab.connId) void api.terminalClose(tab.connId).catch(() => {});
    get().updateTab(id, { connId: null, status: "connecting", statusMessage: "", generation: tab.generation + 1, logging: null });
  },

  setLayout(layout) {
    set((s) => {
      const vis = visiblePanes({ ...s, layout });
      return { layout, panes: [...vis, null, null, null, null].slice(0, 4), focusedPane: 0 };
    });
    setTimeout(() => termRegistry.fitAll(), 50);
  },

  focusPane(i) {
    const vis = visiblePanes(get());
    set({ focusedPane: i, activeTabId: vis[i] ?? get().activeTabId });
  },

  setMultiExec(on) {
    set({ multiExec: on });
    setTimeout(() => termRegistry.fitAll(), 50);
  },

  toggleExcluded(tabId) {
    set((s) => ({ tabs: s.tabs.map((t) => (t.id === tabId ? { ...t, excluded: !t.excluded } : t)) }));
  },

  sendToTerminals(data, tabId) {
    const { tabs, multiExec, activeTabId, settings, guard } = get();
    if (guard) return; // waiting for the user to confirm / cancel a held command
    const origin = tabs.find((t) => t.id === (tabId ?? activeTabId));
    const broadcast = multiExec && (!origin || !origin.excluded);
    const targets = broadcast
      ? tabs.filter((t) => t.connId && !t.excluded && t.status === "connected").map((t) => t.id)
      : origin?.connId
        ? [origin.id]
        : [];
    if (!targets.length) return;

    if (guardApplies(settings.dangerGuard, targets.length, broadcast)) {
      const line = termRegistry.get(origin?.id ?? targets[0])?.detector.currentLine() ?? "";
      const held = scanInput(line, data);
      if (held) {
        if (held.safe) deliver(targets, held.safe);
        set({ guard: { line: held.line, label: held.label, targets, rest: held.rest } });
        return;
      }
    }
    deliver(targets, data);
  },

  markConnected(sessionId) {
    const ws = get().workspace;
    if (!ws.sessions.some((s) => s.id === sessionId)) return;
    const now = Math.floor(Date.now() / 1000);
    void get().saveWorkspace({ ...ws, sessions: ws.sessions.map((s) => (s.id === sessionId ? { ...s, lastConnectedAt: now } : s)) });
  },

  confirmGuard() {
    const g = get().guard;
    if (!g) return;
    set({ guard: null });
    deliver(g.targets, g.rest);
  },

  cancelGuard() {
    const g = get().guard;
    if (!g) return;
    set({ guard: null });
    deliver(g.targets, "\x03\x15"); // Ctrl+C and Ctrl+U: abort command and clear line buffer across Linux, Cisco, MikroTik, Windows
    const first = g.targets[0];
    if (first) termRegistry.get(first)?.focus();
  },

  runMacro(m, tabId) {
    const { tabs, multiExec, activeTabId } = get();
    const origin = tabs.find((t) => t.id === (tabId ?? activeTabId));
    const broadcast = multiExec && (!origin || !origin.excluded);
    const targets = broadcast
      ? tabs.filter((t) => t.connId && !t.excluded && t.status === "connected").map((t) => t.id)
      : origin?.connId
        ? [origin.id]
        : [];

    if (!targets.length) return;

    // Send Ctrl+C (\x03) first to abort any active pager (e.g. Cisco/Linux --More--)
    // or running process, then after a 75ms tick send the macro command cleanly.
    deliver(targets, "\x03");
    setTimeout(() => {
      get().sendToTerminals(expandMacro(m), tabId);
      const id = tabId ?? get().activeTabId;
      if (id) termRegistry.get(id)?.focus();
    }, 75);
  },

  setSelection(selection) {
    set({ selection });
  },
  toggleFolder(id, open) {
    set((s) => {
      const expanded = new Set(s.expanded);
      const willOpen = open ?? !expanded.has(id);
      if (willOpen) expanded.add(id);
      else expanded.delete(id);
      return { expanded };
    });
  },
  setExpanded(expanded) {
    set({ expanded });
  },
  setEditMode(editMode) {
    set({ editMode });
  },
  setSearch(search) {
    set({ search });
  },
  setCategory(category) {
    set({ category });
  },
  setStatusFilter(statusFilter) {
    set({ statusFilter });
  },
  setOnline(online) {
    set({ online });
  },
  setDetectedOs(sessionId, os) {
    set((s) => ({ detectedOs: { ...s.detectedOs, [sessionId]: os } }));
  },

  pushPrompt(p) {
    set((s) => ({ prompts: [...s.prompts, p] }));
  },
  async resolvePrompt(id, accept, values = [], applyToAllRemaining = false) {
    if (applyToAllRemaining) {
      const allPrompts = get().prompts;
      const hostkeyPrompts = allPrompts.filter((p) => p.kind === "hostkey" && p.check.status === "unknown");
      set((s) => ({
        prompts: s.prompts.filter((p) => p.id !== id && !hostkeyPrompts.some((hp) => hp.id === p.id)),
      }));
      await Promise.all([
        api.promptRespond(id, { accept, values }),
        ...hostkeyPrompts.filter((hp) => hp.id !== id).map((hp) => api.promptRespond(hp.id, { accept, values })),
      ]);
      return;
    }
    set((s) => ({ prompts: s.prompts.filter((p) => p.id !== id) }));
    await api.promptRespond(id, { accept, values });
  },
  setTransfer(p) {
    set((s) => ({ transfers: { ...s.transfers, [p.transferId]: p } }));
  },
}));
