import {
  Archive,
  ArrowDownUp,
  Clock,
  Fingerprint,
  FolderPlus,
  Highlighter,
  KeyRound,
  Languages,
  Lock,
  Plus,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useT } from "../../lib/i18n";
import { api } from "../../lib/ipc";
import { matchesQuery, sessionLabel } from "../../lib/search";
import { folderPath, recentSessions } from "../../lib/tree";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import { useWindowControls } from "../../hooks/useWindowControls";
import { SplitControls, WindowControlButtons } from "../ChromeControls";
import { CommandBar } from "../CommandBar";
import { DeviceIcon } from "../DeviceIcon";
import { Sidebar } from "../sidebar/Sidebar";
import { TabBar } from "../TabBar";
import { TerminalGrid } from "../TerminalGrid";
import { ThemeLayoutButton } from "../ThemeLayoutPicker";

export function BentoArcShell({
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
  const creds = useApp((s) => s.credentials);
  const st = useApp.getState;
  const { handleToggleMaximize } = useWindowControls();

  const [spotlight, setSpotlight] = useState("");
  const [spotlightOpen, setSpotlightOpen] = useState(false);

  const quickResults = useMemo(() => {
    if (!spotlight.trim()) return [];
    return workspace.sessions
      .filter((s) => matchesQuery(s, spotlight, folderPath(workspace, s.folderId)))
      .slice(0, 7);
  }, [workspace, spotlight]);

  const recent = recentSessions(workspace);

  return (
    <div
      style={{ background: "var(--pt-canvas-gradient, rgb(var(--pt-navy-950)))" }}
      className="relative flex h-full flex-col gap-2 p-2 overflow-hidden"
      dir="ltr"
    >
      {/* Ambient Radial Glass Backdrop */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(var(--pt-accent)/0.16),transparent_50%),radial-gradient(ellipse_at_bottom_right,rgba(var(--pt-accent-soft)/0.12),transparent_55%)]" />

      {/* Top Floating Island Header */}
      <header
        data-tauri-drag-region
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.hasAttribute("data-tauri-drag-region") || target.tagName === "HEADER") {
            void handleToggleMaximize();
          }
        }}
        className="relative z-30 flex h-11 shrink-0 items-center justify-between gap-3 rounded-2xl border border-navy-700/80 bg-navy-900/90 px-3 backdrop-blur-xl shadow-lg select-none"
      >
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => st().openDialog("about", true)}
            className="flex items-center gap-2 rounded-xl bg-accent/10 border border-accent/30 px-2.5 py-1 hover:bg-accent/20 transition"
          >
            <img src="/logo.svg" alt="NexTerm" className="h-4 w-4" />
            <span className="text-xs font-bold text-slate-100">NexTerm</span>
            <span className="text-[10px] font-mono text-accent">v{APP_VERSION}</span>
          </button>
          <ThemeLayoutButton />
        </div>

        {/* Center Command Spotlight Pill */}
        <div className="relative flex-1 max-w-md">
          <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-accent" />
          <input
            className="w-full rounded-full border border-navy-600/80 bg-navy-950/75 pl-8 pr-4 py-1 text-xs text-slate-100 placeholder-slate-400 outline-none focus:border-accent focus:ring-1 focus:ring-accent/40 transition"
            placeholder={t("quickJumpPh")}
            value={spotlight}
            onFocus={() => setSpotlightOpen(true)}
            onBlur={() => setTimeout(() => setSpotlightOpen(false), 180)}
            onChange={(e) => {
              setSpotlight(e.target.value);
              setSpotlightOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && quickResults.length > 0) {
                st().openSessions([quickResults[0].id]);
                setSpotlight("");
                setSpotlightOpen(false);
              } else if (e.key === "Escape") {
                setSpotlight("");
                setSpotlightOpen(false);
              }
            }}
          />
          {spotlightOpen && spotlight.trim() !== "" && (
            <div className="absolute left-0 right-0 top-full z-50 mt-1.5 rounded-2xl border border-navy-600 bg-navy-900/95 p-1.5 shadow-2xl backdrop-blur-xl">
              {quickResults.length ? (
                quickResults.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={() => {
                      st().openSessions([s.id]);
                      setSpotlight("");
                      setSpotlightOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs hover:bg-accent/15 transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <DeviceIcon type={s.deviceType} size={13} />
                      <span className="font-semibold text-slate-100 truncate">{s.name || sessionLabel(s)}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">{s.host}</span>
                  </button>
                ))
              ) : (
                <div className="px-3 py-2 text-center text-[11px] text-slate-500">{t("noMatch")}</div>
              )}
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <SplitControls compact />
          <button
            type="button"
            data-testid="multiexec"
            className={`btn rounded-xl py-1 px-2 text-xs ${multiExec ? "border-amber-400/60 bg-amber-500/15 text-amber-200" : ""}`}
            onClick={() => st().setMultiExec(!multiExec)}
          >
            <Radio size={12} />
          </button>
          <button
            type="button"
            className={`icon-btn rounded-xl ${highlight ? "icon-btn-active" : ""}`}
            onClick={() => st().updateSettings({ highlightEnabled: !highlight })}
            title={highlight ? t("highlightOn") : t("highlightOff")}
          >
            <Highlighter size={14} />
          </button>
          <button type="button" className="icon-btn rounded-xl" onClick={() => st().openDialog("credentials", true)} title={t("credentials")}>
            <KeyRound size={14} />
          </button>
          <button type="button" className="icon-btn rounded-xl" onClick={() => st().openDialog("configBackups", [])} title={t("backups")}>
            <Archive size={14} />
          </button>
          <button type="button" className="icon-btn rounded-xl" onClick={() => st().openDialog("knownHosts", true)} title={t("hostKeys")}>
            <Fingerprint size={14} />
          </button>
          <button
            type="button"
            className="btn-ghost rounded-xl px-2 font-fa text-xs"
            onClick={() => st().updateSettings({ language: fa ? "en" : "fa" })}
          >
            <Languages size={13} /> {t("language")}
          </button>
          <button type="button" className="icon-btn rounded-xl" onClick={() => st().openDialog("settings", true)} title={t("settings")}>
            <Settings size={14} />
          </button>
          <button type="button" className="icon-btn rounded-xl hover:text-amber-300" onClick={() => void api.vaultLock()} title={t("lock")}>
            <Lock size={14} />
          </button>
          <div className="mx-1 h-4 w-px bg-navy-700" />
          <WindowControlButtons variant="floating" />
        </div>
      </header>

      {/* Floating Islands Workspace */}
      <div className="relative z-10 flex min-h-0 flex-1 gap-0">
        {/* Left Floating Arc Island (Vertical Open Tab Stack + Device Tree) */}
        <div
          style={{ width: sidebarW }}
          className="flex shrink-0 flex-col gap-2 overflow-hidden rounded-2xl border border-navy-700/80 bg-navy-900/90 p-2 backdrop-blur-xl shadow-lg"
        >
          {/* Vertical Tabs Stack inside Sidebar (No horizontal top bar!) */}
          <TabBar variant="vertical" />

          {/* Nested Sidebar Tree */}
          <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-navy-700/60">
            <Sidebar />
          </div>
        </div>

        {/* Subtle Island Gap Resize Handle */}
        <div
          className="w-2 shrink-0 cursor-col-resize rounded-full transition hover:bg-accent/40 mx-0.5"
          onMouseDown={startResize}
        />

        {/* Right Floating Main Bento / Terminal Island */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-navy-700/80 bg-navy-900/90 backdrop-blur-xl shadow-lg">
          {tabs.length > 0 ? (
            <>
              <CommandBar variant="bento" />
              <div className="min-h-0 flex-1">
                <TerminalGrid />
              </div>
            </>
          ) : (
            /* Asymmetric Bento Grid Home Dashboard */
            <div className={`flex-1 overflow-y-auto p-6 ${fa ? "fa" : ""}`} dir={fa ? "rtl" : "ltr"}>
              <div className="mx-auto max-w-5xl grid grid-cols-1 md:grid-cols-12 gap-3.5">
                {/* Hero Bento Tile (8 cols) */}
                <div className="md:col-span-8 rounded-2xl border border-accent/30 bg-gradient-to-br from-accent/15 via-navy-900 to-navy-950 p-6 flex flex-col justify-between">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-3 py-0.5 text-[11px] font-semibold text-accent">
                      <Sparkles size={12} /> Arc Bento Studio · v{APP_VERSION}
                    </div>
                    <h1 className="mt-3 text-2xl font-bold text-slate-100">{t("homeTitle")}</h1>
                    <p className="mt-2 text-xs leading-relaxed text-slate-300 max-w-xl">{t("homeIntro")}</p>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}
                      className="btn-primary rounded-xl py-2 px-4 text-xs"
                    >
                      <Plus size={14} /> {t("newSession")}
                    </button>
                    <button
                      type="button"
                      onClick={() => st().openDialog("folderEditor", { folder: null, parentId: null })}
                      className="btn rounded-xl py-2 px-3 text-xs"
                    >
                      <FolderPlus size={14} /> {t("newFolder")}
                    </button>
                    <button
                      type="button"
                      onClick={() => st().openDialog("importExport", "import")}
                      className="btn rounded-xl py-2 px-3 text-xs"
                    >
                      <ArrowDownUp size={14} /> {t("homeImport")}
                    </button>
                  </div>
                </div>

                {/* Security & Counters Bento Tile (4 cols) */}
                <div className="md:col-span-4 rounded-2xl border border-navy-700 bg-navy-950/70 p-5 flex flex-col justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                    <ShieldCheck size={15} />
                    <span>{t("homeBadge")}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-4">
                    <BentoStat label={t("sessions")} value={workspace.sessions.length} />
                    <BentoStat label={t("folders")} value={workspace.folders.length} />
                    <BentoStat label={t("macros")} value={workspace.macros.length} />
                  </div>
                  <button
                    type="button"
                    onClick={() => st().openDialog("credentials", true)}
                    className="mt-4 flex items-center justify-between rounded-xl border border-navy-700 bg-navy-900 px-3 py-2 text-xs text-slate-300 hover:border-accent/50 transition"
                  >
                    <span className="flex items-center gap-2">
                      <KeyRound size={13} className="text-accent" />
                      {t("homeCreds")}
                    </span>
                    <span className="font-mono font-bold text-accent">{creds.length}</span>
                  </button>
                </div>

                {/* Recent Connections Bento Tile (7 cols) */}
                <div className="md:col-span-7 rounded-2xl border border-navy-700 bg-navy-950/70 p-5">
                  <h3 className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-200">
                    <Clock size={14} className="text-accent" /> {t("recent")}
                  </h3>
                  {recent.length ? (
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {recent.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => st().openSessions([s.id])}
                          className={`flex items-center gap-2.5 rounded-xl border border-navy-700/70 bg-navy-900/80 px-3 py-2 hover:border-accent/60 transition ${fa ? "text-right" : "text-left"}`}
                        >
                          <DeviceIcon type={s.deviceType} size={14} telnet={s.protocol === "telnet"} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-slate-100">{s.name || s.host}</div>
                            <div className="truncate font-mono text-[10.5px] text-slate-400" dir="ltr">{s.host}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="py-4 text-xs text-slate-500">{t("recentEmpty")}</p>
                  )}
                </div>

                {/* Tips & Macros Bento Tile (5 cols) */}
                <div className="md:col-span-5 rounded-2xl border border-navy-700 bg-navy-950/70 p-5 flex flex-col justify-between">
                  <div>
                    <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold text-slate-200">
                      <Zap size={14} className="text-accent" /> {t("tips")}
                    </h3>
                    <div className="space-y-2 text-[11.5px] leading-relaxed text-slate-400">
                      <p>• {t("tip1")}</p>
                      <p>• {t("tip3")}</p>
                      <p>• {t("tip4")}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => st().openDialog("macros", true)}
                    className="mt-4 btn rounded-xl justify-center text-xs"
                  >
                    <Zap size={13} className="text-accent" /> {t("macroTitle")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function BentoStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-navy-700/70 bg-navy-900/90 p-2.5 text-center">
      <div className="text-lg font-bold font-mono text-slate-100">{value}</div>
      <div className="text-[10px] text-slate-400 truncate">{label}</div>
    </div>
  );
}
