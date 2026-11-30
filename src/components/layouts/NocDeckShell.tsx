import {
  Activity,
  Archive,
  ArrowDownUp,
  Clock,
  Fingerprint,
  FolderPlus,
  Highlighter,
  KeyRound,
  Languages,
  Lock,
  Palette,
  PanelLeft,
  Plus,
  Radio,
  Server,
  Settings,
  Shield,
  Terminal,
  Zap,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../../lib/i18n";
import { api } from "../../lib/ipc";
import { recentSessions } from "../../lib/tree";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import { DEVICE_LABELS, type DeviceType } from "../../types";
import { useWindowControls } from "../../hooks/useWindowControls";
import { SplitControls, WindowControlButtons } from "../ChromeControls";
import { CommandBar } from "../CommandBar";
import { DeviceIcon } from "../DeviceIcon";
import { Sidebar } from "../sidebar/Sidebar";
import { TabBar } from "../TabBar";
import { TerminalGrid } from "../TerminalGrid";
import { ThemeLayoutButton, ThemeLayoutQuickModal } from "../ThemeLayoutPicker";

export function NocDeckShell({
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
  const multiExec = useApp((s) => s.multiExec);
  const highlight = useApp((s) => s.settings.highlightEnabled);
  const workspace = useApp((s) => s.workspace);
  const online = useApp((s) => s.online);
  const st = useApp.getState;
  const { handleToggleMaximize } = useWindowControls();

  const [drawerOpen, setDrawerOpen] = useState(true);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString("en-GB", { hour12: false }));

  useEffect(() => {
    const id = setInterval(() => {
      setClock(new Date().toLocaleTimeString("en-GB", { hour12: false }));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const onlineCount = Object.values(online).filter(Boolean).length;
  const totalSessions = workspace.sessions.length;
  const connectedTabs = tabs.filter((x) => x.status === "connected").length;
  const recent = recentSessions(workspace);
  const byType = workspace.sessions.reduce<Partial<Record<DeviceType, number>>>(
    (m, s) => ((m[s.deviceType] = (m[s.deviceType] ?? 0) + 1), m),
    {},
  );

  return (
    <div className="relative flex h-full flex-col bg-navy-950 text-slate-200 overflow-hidden" dir="ltr">
      {/* Tactical HUD Coordinate Grid Background */}
      <div
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(var(--pt-accent), 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(var(--pt-accent), 0.06) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />
      {/* Top HUD Telemetry Ticker Header */}
      <header
        data-tauri-drag-region
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.hasAttribute("data-tauri-drag-region") || target.tagName === "HEADER") {
            void handleToggleMaximize();
          }
        }}
        className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-accent/30 bg-navy-950 pl-3 pr-0 font-mono text-[11px] select-none"
      >
        {/* Left Mission Brand + Drawer Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(!drawerOpen)}
            className={`flex items-center gap-1.5 rounded-sm border px-2 py-1 text-[10.5px] font-bold transition ${
              drawerOpen
                ? "border-accent/60 bg-accent/15 text-accent"
                : "border-navy-600 bg-navy-900 text-slate-300 hover:border-accent/40"
            }`}
            title={t("toggleDrawer")}
          >
            <PanelLeft size={13} />
            <span>NODES [{totalSessions}]</span>
          </button>

          <button
            type="button"
            onClick={() => st().openDialog("about", true)}
            className="flex items-center gap-1.5 px-1.5 py-0.5 hover:opacity-85 transition"
          >
            <Terminal size={14} className="text-accent" />
            <span className="font-bold tracking-wider text-slate-100">NOC//DECK</span>
            <span className="text-[10px] text-accent">v{APP_VERSION}</span>
          </button>
        </div>

        {/* Center Live HUD Telemetry Gauges */}
        <div data-tauri-drag-region className="hidden lg:flex items-center gap-3 px-3">
          <div className="flex items-center gap-1.5 rounded-sm border border-navy-700 bg-navy-900/90 px-2.5 py-0.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-slate-400">ONLINE:</span>
            <span className="font-bold text-emerald-400">
              {onlineCount}/{totalSessions}
            </span>
          </div>

          <div className="flex items-center gap-1.5 rounded-sm border border-navy-700 bg-navy-900/90 px-2.5 py-0.5">
            <Activity size={11} className="text-accent" />
            <span className="text-slate-400">CHANNELS:</span>
            <span className="font-bold text-accent">
              {connectedTabs}/{tabs.length}
            </span>
          </div>

          <button
            type="button"
            data-testid="multiexec"
            onClick={() => st().setMultiExec(!multiExec)}
            className={`flex items-center gap-1.5 rounded-sm border px-2.5 py-0.5 transition ${
              multiExec
                ? "border-amber-400 bg-amber-500/20 text-amber-300 font-bold"
                : "border-navy-700 bg-navy-900/90 text-slate-400 hover:text-slate-200"
            }`}
          >
            <Radio size={11} className={multiExec ? "animate-pulse" : ""} />
            <span>MULTIEXEC: {multiExec ? "ARMED" : "OFF"}</span>
          </button>

          <div className="flex items-center gap-1.5 rounded-sm border border-navy-700 bg-navy-900/90 px-2.5 py-0.5 text-slate-300">
            <Clock size={11} className="text-accent" />
            <span>{clock}</span>
          </div>
        </div>

        {/* Right Split + Layout + Window Controls */}
        <div className="flex items-center gap-1.5 h-full shrink-0">
          <SplitControls compact />
          <ThemeLayoutButton />
          <button
            type="button"
            onClick={() => st().updateSettings({ language: fa ? "en" : "fa" })}
            className="rounded-sm border border-navy-700 bg-navy-900 px-2 py-1 font-fa text-[10.5px] text-slate-300 hover:border-accent/40"
          >
            {t("language")}
          </button>
          <WindowControlButtons variant="compact" />
        </div>
      </header>

      {/* Main Tactical Split Area */}
      <div className="flex min-h-0 flex-1 relative">
        {/* Collapsible Left Nodes Drawer */}
        {drawerOpen && (
          <>
            <div style={{ width: sidebarW }} className="shrink-0 border-r border-accent/25 bg-navy-900">
              <Sidebar />
            </div>
            <div
              className="w-1 shrink-0 cursor-col-resize bg-transparent transition hover:bg-accent/50"
              onMouseDown={startResize}
            />
          </>
        )}

        {/* Main Workspace Canvas + Bottom Floating Glass Command Dock */}
        <main className="relative flex min-w-0 flex-1 flex-col bg-navy-950">
          <TabBar
            variant="noc"
            onNewTabClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}
          />

          {tabs.length > 0 ? (
            <>
              <CommandBar variant="noc" />
              <div className="min-h-0 flex-1 pb-12">
                <TerminalGrid />
              </div>
            </>
          ) : (
            /* Tactical NOC Mission Control Home Dashboard */
            <div className={`flex-1 overflow-y-auto p-6 pb-20 ${fa ? "fa" : ""}`} dir={fa ? "rtl" : "ltr"}>
              <div className="mx-auto max-w-5xl space-y-5">
                {/* Tactical Hero Banner */}
                <div className="relative overflow-hidden rounded-sm border border-accent/40 bg-navy-900/90 p-6 shadow-[0_0_24px_rgba(var(--pt-accent)/0.08)]">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold tracking-widest text-accent">
                        <Shield size={13} /> TACTICAL NOC COMMAND CENTER · AES-256-GCM
                      </div>
                      <h1 className="mt-2 text-2xl font-bold text-slate-100">{t("homeTitle")}</h1>
                      <p className="mt-1.5 text-xs text-slate-300 max-w-2xl leading-relaxed">{t("homeIntro")}</p>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <div className="rounded-sm border border-accent/40 bg-navy-950 px-4 py-2.5 text-center">
                        <div className="text-xl font-black text-accent">{totalSessions}</div>
                        <div className="text-[9.5px] uppercase text-slate-400">NODES</div>
                      </div>
                      <div className="rounded-sm border border-emerald-500/40 bg-navy-950 px-4 py-2.5 text-center">
                        <div className="text-xl font-black text-emerald-400">{onlineCount}</div>
                        <div className="text-[9.5px] uppercase text-slate-400">ONLINE</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Device Type Tactical Breakdown + Recent Telemetry Feed */}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-sm border border-navy-700 bg-navy-900 p-4">
                    <h3 className="mb-3 flex items-center gap-2 font-mono text-xs font-bold uppercase text-accent">
                      <Server size={13} /> INFRASTRUCTURE MATRIX
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(byType) as DeviceType[]).map((d) => (
                        <div key={d} className="flex items-center justify-between rounded-sm border border-navy-700 bg-navy-950/70 px-3 py-2 text-xs">
                          <span className="flex items-center gap-2 text-slate-300">
                            <DeviceIcon type={d} size={13} />
                            {DEVICE_LABELS[d]}
                          </span>
                          <span className="font-mono font-bold text-accent">{byType[d]}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-sm border border-navy-700 bg-navy-900 p-4">
                    <h3 className="mb-3 flex items-center gap-2 font-mono text-xs font-bold uppercase text-accent">
                      <Activity size={13} /> {t("recent")}
                    </h3>
                    <div className="space-y-1.5">
                      {recent.slice(0, 6).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => st().openSessions([s.id])}
                          className="flex w-full items-center justify-between rounded-sm border border-navy-800 bg-navy-950/70 px-3 py-1.5 text-xs hover:border-accent/60 transition"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <DeviceIcon type={s.deviceType} size={13} />
                            <span className="truncate font-semibold text-slate-100">{s.name || s.host}</span>
                          </div>
                          <span className="font-mono text-[10.5px] text-accent" dir="ltr">{s.host}</span>
                        </button>
                      ))}
                      {!recent.length && <div className="text-xs text-slate-500 py-4">{t("recentEmpty")}</div>}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Floating Glass Command Dock */}
          <div className="pointer-events-none absolute bottom-2 left-0 right-0 z-30 flex justify-center px-4">
            <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-accent/35 bg-navy-900/90 px-2.5 py-1.5 backdrop-blur-xl shadow-2xl">
              <DockBtn active={drawerOpen} icon={<PanelLeft size={15} />} label={t("toggleDrawer")} onClick={() => setDrawerOpen(!drawerOpen)} />
              <DockBtn icon={<Plus size={15} />} label={t("newSession")} onClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })} />
              <DockBtn icon={<FolderPlus size={15} />} label={t("newFolder")} onClick={() => st().openDialog("folderEditor", { folder: null, parentId: null })} />
              <DockBtn icon={<ArrowDownUp size={15} />} label={t("importExport")} onClick={() => st().openDialog("importExport", "import")} />
              <div className="mx-1 h-5 w-px bg-navy-700" />
              <DockBtn icon={<KeyRound size={15} />} label={t("credentials")} onClick={() => st().openDialog("credentials", true)} />
              <DockBtn icon={<Fingerprint size={15} />} label={t("hostKeys")} onClick={() => st().openDialog("knownHosts", true)} />
              <DockBtn icon={<Archive size={15} />} label={t("backups")} onClick={() => st().openDialog("configBackups", [])} />
              <DockBtn icon={<Zap size={15} />} label={t("macroTitle")} onClick={() => st().openDialog("macros", true)} />
              <div className="mx-1 h-5 w-px bg-navy-700" />
              <DockBtn active={multiExec} icon={<Radio size={15} className={multiExec ? "text-amber-400 animate-pulse" : ""} />} label="MultiExec" onClick={() => st().setMultiExec(!multiExec)} />
              <DockBtn active={highlight} icon={<Highlighter size={15} />} label={highlight ? t("highlightOn") : t("highlightOff")} onClick={() => st().updateSettings({ highlightEnabled: !highlight })} />
              <DockBtn icon={<Palette size={15} className="text-accent" />} label={t("layoutQuickBtn")} onClick={() => setShowThemeModal(true)} />
              <DockBtn icon={<Languages size={15} />} label={t("language")} onClick={() => st().updateSettings({ language: fa ? "en" : "fa" })} />
              <DockBtn icon={<Settings size={15} />} label={t("settings")} onClick={() => st().openDialog("settings", true)} />
              <DockBtn icon={<Lock size={15} className="hover:text-amber-300" />} label={t("lock")} onClick={() => void api.vaultLock()} />
            </div>
          </div>
        </main>
      </div>

      {showThemeModal && <ThemeLayoutQuickModal onClose={() => setShowThemeModal(false)} />}
    </div>
  );
}

function DockBtn({
  icon,
  label,
  onClick,
  active,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`group flex h-8 w-8 items-center justify-center rounded-xl transition-all hover:-translate-y-0.5 ${
        active
          ? "bg-accent/20 text-accent ring-1 ring-accent/50"
          : "text-slate-300 hover:bg-navy-800 hover:text-accent"
      }`}
    >
      {icon}
    </button>
  );
}
