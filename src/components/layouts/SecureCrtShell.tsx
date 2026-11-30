import {
  Archive,
  ArrowDownUp,
  Fingerprint,
  FolderPlus,
  Highlighter,
  Info,
  KeyRound,
  Languages,
  Lock,
  Palette,
  Plus,
  Radio,
  Server,
  Settings,
  Terminal,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { ThemeLayoutButton } from "../ThemeLayoutPicker";

export function SecureCrtShell({ initialSidebarW }: { initialSidebarW: number }) {
  const t = useT();
  const lang = useApp((s) => s.settings.language ?? "fa");
  const fa = lang === "fa";
  const tabs = useApp((s) => s.tabs);
  const multiExec = useApp((s) => s.multiExec);
  const highlight = useApp((s) => s.settings.highlightEnabled);
  const workspace = useApp((s) => s.workspace);
  const st = useApp.getState;
  const { handleToggleMaximize } = useWindowControls();

  const [rightW, setRightW] = useState(initialSidebarW);
  const dragging = useRef(false);

  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (!dragging.current) return;
      setRightW(Math.min(640, Math.max(240, window.innerWidth - e.clientX)));
    };
    const up = () => {
      if (dragging.current) {
        dragging.current = false;
        document.body.style.cursor = "";
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  const byType = workspace.sessions.reduce<Partial<Record<DeviceType, number>>>(
    (m, s) => ((m[s.deviceType] = (m[s.deviceType] ?? 0) + 1), m),
    {},
  );
  const recent = recentSessions(workspace);

  return (
    <div className="flex h-full flex-col bg-navy-950 text-slate-200" dir="ltr">
      {/* Compact Enterprise Workstation Header */}
      <header
        data-tauri-drag-region
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.hasAttribute("data-tauri-drag-region") || target.tagName === "HEADER") {
            void handleToggleMaximize();
          }
        }}
        className="flex h-9 shrink-0 items-center border-b border-navy-700 bg-navy-900 pl-2.5 pr-0 text-xs select-none"
      >
        <div className="flex items-center gap-2 mr-3">
          <Terminal size={15} className="text-accent" />
          <span className="font-bold tracking-tight text-slate-100">NexTerm</span>
          <span className="rounded-sm bg-navy-800 border border-navy-600 px-1.5 py-0.2 font-mono text-[10px] text-accent">
            CRT v{APP_VERSION}
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            className="btn-ghost rounded-sm px-2 py-1 text-[11px]"
            onClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}
            title={t("newSession")}
          >
            <Plus size={13} className="text-accent" /> {t("newSession")}
          </button>
          <button
            type="button"
            className="btn-ghost rounded-sm px-2 py-1 text-[11px]"
            onClick={() => st().openDialog("folderEditor", { folder: null, parentId: null })}
            title={t("newFolder")}
          >
            <FolderPlus size={13} />
          </button>
          <button
            type="button"
            className="btn-ghost rounded-sm px-2 py-1 text-[11px]"
            onClick={() => st().openDialog("importExport", "import")}
            title={t("importExport")}
          >
            <ArrowDownUp size={13} /> {t("importExport")}
          </button>
          <div className="mx-1 h-4 w-px bg-navy-700" />
          <button type="button" className="icon-btn rounded-sm h-7 w-7" onClick={() => st().openDialog("credentials", true)} title={t("credentials")}>
            <KeyRound size={13} />
          </button>
          <button type="button" className="icon-btn rounded-sm h-7 w-7" onClick={() => st().openDialog("knownHosts", true)} title={t("hostKeys")}>
            <Fingerprint size={13} />
          </button>
          <button type="button" className="icon-btn rounded-sm h-7 w-7" onClick={() => st().openDialog("configBackups", [])} title={t("backups")}>
            <Archive size={13} />
          </button>
          <button type="button" className="icon-btn rounded-sm h-7 w-7" onClick={() => st().openDialog("macros", true)} title={t("macroTitle")}>
            <Zap size={13} />
          </button>
        </div>

        <div data-tauri-drag-region className="flex-1 h-full min-w-4" />

        <div className="flex items-center gap-1 mr-1">
          <SplitControls compact />
          <button
            type="button"
            data-testid="multiexec"
            className={`btn rounded-sm py-0.5 px-2 text-[11px] ${multiExec ? "border-amber-400/70 bg-amber-500/15 text-amber-300" : ""}`}
            onClick={() => st().setMultiExec(!multiExec)}
          >
            <Radio size={12} /> MultiExec
          </button>
          <button
            type="button"
            className={`icon-btn rounded-sm h-7 w-7 ${highlight ? "icon-btn-active" : ""}`}
            onClick={() => st().updateSettings({ highlightEnabled: !highlight })}
            title={highlight ? t("highlightOn") : t("highlightOff")}
          >
            <Highlighter size={13} />
          </button>
          <ThemeLayoutButton />
          <button
            type="button"
            className="btn-ghost rounded-sm px-1.5 font-fa text-[11px]"
            onClick={() => st().updateSettings({ language: fa ? "en" : "fa" })}
          >
            <Languages size={12} /> {t("language")}
          </button>
          <button type="button" className="icon-btn rounded-sm h-7 w-7" onClick={() => st().openDialog("settings", true)} title={t("settings")}>
            <Settings size={13} />
          </button>
          <button type="button" className="icon-btn rounded-sm h-7 w-7" onClick={() => st().openDialog("about", true)} title={t("about")}>
            <Info size={13} />
          </button>
          <button type="button" className="icon-btn rounded-sm h-7 w-7 hover:text-amber-300" onClick={() => void api.vaultLock()} title={t("lock")}>
            <Lock size={13} />
          </button>
        </div>

        <WindowControlButtons variant="compact" />
      </header>

      {/* Main Split Workspace: Terminal Left/Center + RIGHT-DOCKED Session Manager */}
      <div className="flex min-h-0 flex-1">
        {/* Left/Center Terminal Area */}
        <main className="flex min-w-0 flex-1 flex-col bg-navy-950">
          <TabBar
            variant="securecrt"
            onNewTabClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}
          />

          {tabs.length ? (
            <>
              <div className="min-h-0 flex-1">
                <TerminalGrid />
              </div>
              {/* Signature Bottom Physical Button Bar */}
              <CommandBar variant="securecrt" />
            </>
          ) : (
            /* Enterprise Matrix Dashboard Home */
            <div className={`flex-1 overflow-y-auto p-6 ${fa ? "fa" : ""}`} dir={fa ? "rtl" : "ltr"}>
              <div className="mx-auto max-w-5xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 border border-navy-700 bg-navy-900 p-5 rounded-sm">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-accent">
                      ENTERPRISE WORKSTATION · v{APP_VERSION}
                    </div>
                    <h1 className="text-2xl font-bold text-slate-100 mt-1">{t("homeTitle")}</h1>
                    <p className="text-xs text-slate-400 mt-1 max-w-2xl">{t("homeIntro")}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}
                      className="btn-primary rounded-sm text-xs py-2 px-4"
                    >
                      <Plus size={14} /> {t("newSession")}
                    </button>
                    <button
                      type="button"
                      onClick={() => st().openDialog("macros", true)}
                      className="btn rounded-sm text-xs py-2 px-3"
                    >
                      <Zap size={14} /> {t("macroTitle")}
                    </button>
                  </div>
                </div>

                {/* Two Column Enterprise Inventory + Recent Connections Table */}
                <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
                  {/* Category Inventory Breakdown */}
                  <div className="border border-navy-700 bg-navy-900 p-4 rounded-sm space-y-3">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300 border-b border-navy-700 pb-2">
                      <Server size={13} className="text-accent" />
                      {t("sessions")} ({workspace.sessions.length})
                    </h3>
                    <div className="space-y-2.5">
                      {(Object.keys(byType) as DeviceType[]).map((d) => {
                        const count = byType[d] ?? 0;
                        const pct = Math.max(8, Math.round((count / Math.max(1, workspace.sessions.length)) * 100));
                        return (
                          <div key={d} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="flex items-center gap-1.5 text-slate-300">
                                <DeviceIcon type={d} size={13} />
                                {DEVICE_LABELS[d]}
                              </span>
                              <span className="font-mono font-bold text-slate-100">{count}</span>
                            </div>
                            <div className="h-1.5 w-full bg-navy-800 overflow-hidden rounded-sm">
                              <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                      {workspace.sessions.length === 0 && (
                        <div className="text-xs text-slate-500 py-4">{t("noSessions")}</div>
                      )}
                    </div>
                  </div>

                  {/* Recent Engineering Connections Log */}
                  <div className="border border-navy-700 bg-navy-900 rounded-sm overflow-hidden flex flex-col">
                    <div className="border-b border-navy-700 bg-navy-850 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center justify-between">
                      <span>{t("recent")}</span>
                      <Palette size={13} className="text-slate-500" />
                    </div>
                    {recent.length ? (
                      <div className="divide-y divide-navy-800">
                        {recent.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => st().openSessions([s.id])}
                            className="flex w-full items-center justify-between px-4 py-2.5 text-xs hover:bg-navy-800 transition"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <DeviceIcon type={s.deviceType} size={14} telnet={s.protocol === "telnet"} />
                              <span className="font-semibold text-slate-100 truncate">{s.name || s.host}</span>
                              <span className="font-mono text-[11px] text-slate-400" dir="ltr">
                                {s.protocol.toUpperCase()} · {s.host}:{s.port}
                              </span>
                            </div>
                            <span className="rounded-sm border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10.5px] font-semibold text-accent">
                              {t("connect")}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="p-8 text-center text-xs text-slate-500">{t("recentEmpty")}</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Resize Handle */}
        <div
          className="w-1 shrink-0 cursor-col-resize bg-transparent transition hover:bg-accent/50"
          onMouseDown={() => {
            dragging.current = true;
            document.body.style.cursor = "col-resize";
          }}
        />

        {/* RIGHT-SIDE Session Manager Sidebar */}
        <div style={{ width: rightW }} className="shrink-0 border-l border-navy-700 bg-navy-900">
          <Sidebar />
        </div>
      </div>
    </div>
  );
}
