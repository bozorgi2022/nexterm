import {
  Archive,
  ArrowDownUp,
  Fingerprint,
  Folder,
  FolderOpen,
  Highlighter,
  KeyRound,
  Languages,
  Lock,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Play,
  Plus,
  Radio,
  Search,
  Server,
  Settings,
  Terminal,
  Zap,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useT } from "../../lib/i18n";
import { api } from "../../lib/ipc";
import { matchesQuery, sessionLabel } from "../../lib/search";
import { folderPath } from "../../lib/tree";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import { useWindowControls } from "../../hooks/useWindowControls";
import { SplitControls, WindowControlButtons } from "../ChromeControls";
import { CommandBar } from "../CommandBar";
import { DeviceIcon, StatusDot } from "../DeviceIcon";
import { OsIcon } from "../OsIcon";
import { SftpPanel } from "../SftpPanel";
import { Sidebar } from "../sidebar/Sidebar";
import { TabBar } from "../TabBar";
import { TerminalGrid } from "../TerminalGrid";
import { ThemeLayoutButton, ThemeLayoutQuickModal } from "../ThemeLayoutPicker";

type TermiusView = "terminal" | "hosts" | "sftp";

export function TermiusShell({
  sidebarW,
  startResize,
}: {
  sidebarW: number;
  startResize: () => void;
}) {
  const t = useT();
  const lang = useApp((s) => s.settings.language ?? "fa");
  const fa = lang === "fa";
  const tabs = useApp((s) => s.tabs);
  const activeTabId = useApp((s) => s.activeTabId);
  const workspace = useApp((s) => s.workspace);
  const online = useApp((s) => s.online);
  const detectedOs = useApp((s) => s.detectedOs);
  const multiExec = useApp((s) => s.multiExec);
  const highlight = useApp((s) => s.settings.highlightEnabled);
  const st = useApp.getState;

  const [viewMode, setViewMode] = useState<TermiusView>("hosts");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [hostSearch, setHostSearch] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const { handleToggleMaximize } = useWindowControls();

  // Auto-show terminal when user has open tabs and has not explicitly stayed on hosts/sftp
  const effectiveView: TermiusView =
    tabs.length === 0 ? (viewMode === "sftp" ? "sftp" : "hosts") : viewMode === "hosts" ? "hosts" : viewMode === "sftp" ? "sftp" : "terminal";

  const activeSftpTab =
    tabs.find(
      (tb) =>
        tb.id === activeTabId &&
        tb.status === "connected" &&
        tb.connId &&
        workspace.sessions.find((s) => s.id === tb.sessionId)?.protocol === "ssh",
    ) ??
    tabs.find(
      (tb) =>
        tb.status === "connected" &&
        tb.connId &&
        workspace.sessions.find((s) => s.id === tb.sessionId)?.protocol === "ssh",
    );

  const filteredSessions = useMemo(() => {
    return workspace.sessions.filter((s) => {
      if (selectedFolderId && s.folderId !== selectedFolderId) return false;
      return matchesQuery(s, hostSearch, folderPath(workspace, s.folderId));
    });
  }, [workspace, selectedFolderId, hostSearch]);

  const openAndSwitchToTerminal = (ids: string[]) => {
    st().openSessions(ids);
    setViewMode("terminal");
  };

  return (
    <div className="flex h-full bg-navy-950 text-slate-200" dir="ltr">
      {/* Far-Left Primary Termius Icon Navigation Rail */}
      <nav className="flex w-[56px] shrink-0 flex-col items-center border-r border-navy-700/80 bg-navy-900 py-2.5 justify-between select-none">
        <div className="flex flex-col items-center gap-1.5 w-full">
          {/* App Brand / Vault Home */}
          <button
            type="button"
            onClick={() => setViewMode("hosts")}
            className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl border border-accent/40 bg-accent/15 shadow-sm hover:scale-105 transition"
            title={`NexTerm v${APP_VERSION}`}
          >
            <img src="/logo.svg" alt="NexTerm" className="h-5 w-5" />
          </button>

          <RailBtn
            active={effectiveView === "hosts"}
            icon={<Server size={17} />}
            label={t("hostsTitle")}
            onClick={() => setViewMode("hosts")}
          />
          {tabs.length > 0 && (
            <RailBtn
              active={effectiveView === "terminal"}
              icon={<Terminal size={17} />}
              label="Terminals"
              badge={tabs.length}
              onClick={() => setViewMode("terminal")}
            />
          )}
          <RailBtn
            active={effectiveView === "sftp"}
            icon={<FolderOpen size={17} />}
            label="SFTP"
            onClick={() => setViewMode("sftp")}
          />

          <div className="my-1.5 w-6 border-t border-navy-700/80" />

          <RailBtn
            icon={<KeyRound size={17} />}
            label={t("credentials")}
            onClick={() => st().openDialog("credentials", true)}
          />
          <RailBtn
            icon={<Zap size={17} />}
            label={t("snippetsTitle")}
            onClick={() => st().openDialog("macros", true)}
          />
          <RailBtn
            icon={<Fingerprint size={17} />}
            label={t("hostKeys")}
            onClick={() => st().openDialog("knownHosts", true)}
          />
          <RailBtn
            icon={<Archive size={17} />}
            label={t("backups")}
            onClick={() => st().openDialog("configBackups", [])}
          />
          <RailBtn
            icon={<ArrowDownUp size={17} />}
            label={t("importExport")}
            onClick={() => st().openDialog("importExport", "import")}
          />
        </div>

        {/* Bottom Utility Rail Buttons */}
        <div className="flex flex-col items-center gap-1.5 w-full">
          <RailBtn
            active={multiExec}
            icon={<Radio size={17} className={multiExec ? "text-amber-400 animate-pulse" : ""} />}
            label="MultiExec"
            onClick={() => st().setMultiExec(!multiExec)}
          />
          <RailBtn
            active={highlight}
            icon={<Highlighter size={17} />}
            label={highlight ? t("highlightOn") : t("highlightOff")}
            onClick={() => st().updateSettings({ highlightEnabled: !highlight })}
          />
          <RailBtn
            icon={<Palette size={17} className="text-accent" />}
            label={t("layoutQuickBtn")}
            onClick={() => setShowThemeModal(true)}
          />
          <RailBtn
            icon={<Languages size={17} />}
            label={t("language")}
            onClick={() => st().updateSettings({ language: fa ? "en" : "fa" })}
          />
          <RailBtn
            icon={<Settings size={17} />}
            label={t("settings")}
            onClick={() => st().openDialog("settings", true)}
          />
          <RailBtn
            icon={<Lock size={17} className="hover:text-amber-300" />}
            label={t("lock")}
            onClick={() => void api.vaultLock()}
          />
        </div>
      </nav>

      {/* Main Content Area (Top Unified Header + Drawer + Canvas) */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Termius Unified Top Header (Drawer Toggle + Hosts Pill + Integrated Tabs + Split + Window Controls) */}
        <header
          data-tauri-drag-region
          onDoubleClick={(e) => {
            const target = e.target as HTMLElement;
            if (target.hasAttribute("data-tauri-drag-region") || target.tagName === "HEADER") {
              void handleToggleMaximize();
            }
          }}
          className="flex h-11 shrink-0 items-center gap-2 border-b border-navy-700/80 bg-navy-950 pl-2.5 pr-0 select-none"
        >
          <button
            type="button"
            onClick={() => setDrawerOpen(!drawerOpen)}
            className="icon-btn shrink-0"
            title={t("toggleDrawer")}
          >
            {drawerOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
          </button>

          <button
            type="button"
            onClick={() => setViewMode("hosts")}
            className={`flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
              effectiveView === "hosts"
                ? "border-accent/60 bg-accent/15 text-accent"
                : "border-navy-700 bg-navy-900 text-slate-300 hover:border-navy-500"
            }`}
          >
            <Server size={12} />
            <span>{t("hostsTitle")}</span>
          </button>

          {/* Integrated Top Tab Strip */}
          {tabs.length > 0 ? (
            <div
              className="min-w-0 flex-1 flex items-center"
              onClick={() => {
                if (effectiveView !== "terminal") setViewMode("terminal");
              }}
            >
              <TabBar variant="termius" compact />
            </div>
          ) : (
            <div data-tauri-drag-region className="flex-1 h-full" />
          )}

          <div className="flex items-center gap-1.5 shrink-0 mr-1">
            {tabs.length > 0 && effectiveView === "terminal" && <SplitControls compact />}
            <ThemeLayoutButton />
            <button
              type="button"
              onClick={() => st().openDialog("sessionEditor", { session: null, folderId: selectedFolderId })}
              className="btn-primary h-7 rounded-lg px-2.5 text-[11px]"
            >
              <Plus size={13} />
              <span className="hidden sm:inline">{t("newSession")}</span>
            </button>
          </div>

          <WindowControlButtons variant="compact" />
        </header>

        {/* Body: Collapsible Hosts Sidebar + Main View */}
        <div className="flex min-h-0 flex-1">
          {drawerOpen && (
            <>
              <div style={{ width: sidebarW }} className="shrink-0 border-r border-navy-700/70 bg-navy-900">
                <Sidebar />
              </div>
              <div
                className="w-1 shrink-0 cursor-col-resize bg-transparent transition hover:bg-accent/50"
                onMouseDown={startResize}
              />
            </>
          )}

          <main className="flex min-w-0 flex-1 flex-col bg-navy-950">
            {effectiveView === "terminal" && tabs.length > 0 ? (
              <>
                <CommandBar variant="termius" />
                <div className="min-h-0 flex-1">
                  <TerminalGrid />
                </div>
              </>
            ) : effectiveView === "sftp" ? (
              activeSftpTab ? (
                <div className="flex-1 min-h-0 flex flex-col p-3">
                  <div className="flex-1 min-h-0 rounded-xl border border-navy-700 overflow-hidden shadow-lg">
                    <SftpPanel tab={activeSftpTab} embedded />
                  </div>
                </div>
              ) : (
                <div className={`flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400 ${fa ? "fa" : ""}`} dir={fa ? "rtl" : "ltr"}>
                  <FolderOpen size={44} className="mb-3 text-accent/50" />
                  <h2 className="text-base font-bold text-slate-100 mb-1">SFTP File Browser</h2>
                  <p className="max-w-md text-xs text-slate-400 leading-relaxed">{t("noActiveSftpSession")}</p>
                </div>
              )
            ) : (
              /* Termius Signature Visual Groups & Host Cards Grid */
              <div className={`flex-1 overflow-y-auto p-6 ${fa ? "fa" : ""}`} dir={fa ? "rtl" : "ltr"}>
                <div className="mx-auto max-w-6xl space-y-6">
                  {/* Spotlight Search + Primary CTA Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="text-xl font-bold text-slate-100">{t("hostsTitle")}</h1>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {workspace.folders.length} {t("folders")} · {workspace.sessions.length} {t("sessions")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-64">
                        <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                        <input
                          className="input rounded-xl pl-8 text-xs"
                          dir="ltr"
                          placeholder={t("quickJumpPh")}
                          value={hostSearch}
                          onChange={(e) => setHostSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && filteredSessions.length > 0) {
                              openAndSwitchToTerminal([filteredSessions[0].id]);
                            }
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => st().openDialog("sessionEditor", { session: null, folderId: selectedFolderId })}
                        className="btn-primary rounded-xl py-2 px-3.5 text-xs"
                      >
                        <Plus size={14} /> {t("newSession")}
                      </button>
                    </div>
                  </div>

                  {/* Groups / Folders Horizontal Strip */}
                  {workspace.folders.length > 0 && (
                    <div>
                      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {t("folders")}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedFolderId(null)}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                            selectedFolderId === null
                              ? "border-accent bg-accent/15 text-accent"
                              : "border-navy-700 bg-navy-900 text-slate-300 hover:border-navy-500"
                          }`}
                        >
                          <Folder size={14} />
                          <span>{t("allGroups")}</span>
                          <span className="rounded-full bg-navy-800 px-1.5 py-0.2 text-[10px] font-mono">
                            {workspace.sessions.length}
                          </span>
                        </button>
                        {workspace.folders.map((f) => {
                          const cnt = workspace.sessions.filter((s) => s.folderId === f.id).length;
                          const active = selectedFolderId === f.id;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setSelectedFolderId(active ? null : f.id)}
                              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                                active
                                  ? "border-accent bg-accent/15 text-accent"
                                  : "border-navy-700 bg-navy-900 text-slate-300 hover:border-navy-500"
                              }`}
                            >
                              <Folder size={14} style={{ color: f.color ?? undefined }} />
                              <span>{f.name}</span>
                              <span className="rounded-full bg-navy-800 px-1.5 py-0.2 text-[10px] font-mono text-slate-400">
                                {cnt}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Hosts Cards Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3" dir="ltr">
                    {filteredSessions.map((s) => {
                      const isOnline = online[s.id];
                      const activeCnt = tabs.filter((tb) => tb.sessionId === s.id).length;
                      const dot =
                        activeCnt > 0 ? "connected" : isOnline === true ? "online" : isOnline === false ? "offline" : "unknown";
                      return (
                        <div
                          key={s.id}
                          onClick={() => openAndSwitchToTerminal([s.id])}
                          className="group relative flex cursor-pointer flex-col justify-between rounded-xl border border-navy-700/80 bg-navy-900 p-3.5 transition hover:border-accent/60 hover:bg-navy-850 hover:shadow-glow"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-800 border border-navy-700 group-hover:border-accent/40">
                                <DeviceIcon type={s.deviceType} size={17} telnet={s.protocol === "telnet"} />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate text-[13px] font-bold text-slate-100">
                                  {s.name || sessionLabel(s)}
                                </div>
                                <div className="truncate font-mono text-[11px] text-slate-400">
                                  {s.username ? `${s.username}@` : ""}{s.host}:{s.port}
                                </div>
                              </div>
                            </div>
                            <StatusDot state={dot} />
                          </div>

                          <div className="mt-3 flex items-center justify-between pt-2 border-t border-navy-800">
                            <div className="flex items-center gap-1.5">
                              <OsIcon
                                os={detectedOs?.[s.id] || s.osProfile || (s.deviceType === "linux_server" ? "linux" : "generic")}
                                size={12}
                              />
                              <span className="rounded bg-navy-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-400">
                                {s.protocol}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  st().openDialog("sessionEditor", { session: s, folderId: s.folderId });
                                }}
                                className="icon-btn h-6 w-6"
                                title={t("edit")}
                              >
                                <Pencil size={11} />
                              </button>
                              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent/15 text-accent">
                                <Play size={11} />
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {filteredSessions.length === 0 && (
                    <div className="rounded-xl border border-dashed border-navy-700 p-10 text-center text-xs text-slate-500">
                      {t("noMatch")}
                    </div>
                  )}
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {showThemeModal && <ThemeLayoutQuickModal onClose={() => setShowThemeModal(false)} />}
    </div>
  );
}

function RailBtn({
  icon,
  label,
  onClick,
  active,
  badge,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`relative flex h-9 w-10 items-center justify-center rounded-xl transition ${
        active
          ? "bg-accent/15 text-accent ring-1 ring-accent/40"
          : "text-slate-400 hover:bg-navy-800 hover:text-slate-100"
      }`}
    >
      {active && <span className="absolute -left-2 h-5 w-1 rounded-r-full bg-accent" />}
      {icon}
      {badge !== undefined && badge > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[9.5px] font-bold text-[rgb(var(--pt-btn-primary-text))]">
          {badge}
        </span>
      )}
    </button>
  );
}
