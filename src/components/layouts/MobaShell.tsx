import {
  Archive,
  ArrowDownUp,
  Columns2,
  Fingerprint,
  FolderOpen,
  FolderPlus,
  Grid2x2,
  Highlighter,
  Info,
  KeyRound,
  Languages,
  LayoutTemplate,
  Lock,
  Monitor,
  Palette,
  Play,
  Plus,
  Radio,
  Rows2,
  Server,
  Settings,
  Square,
  Terminal,
  Zap,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useT } from "../../lib/i18n";
import { api } from "../../lib/ipc";
import { macrosFor } from "../../lib/macros";
import { recentSessions } from "../../lib/tree";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import { useWindowControls } from "../../hooks/useWindowControls";
import { WindowControlButtons } from "../ChromeControls";
import { CommandBar } from "../CommandBar";
import { DeviceIcon } from "../DeviceIcon";
import { SftpPanel } from "../SftpPanel";
import { Sidebar } from "../sidebar/Sidebar";
import { TabBar } from "../TabBar";
import { TerminalGrid } from "../TerminalGrid";
import { ThemeLayoutQuickModal } from "../ThemeLayoutPicker";

type MobaSidebarMode = "sessions" | "sftp" | "macros";
type MobaMenuKey = "session" | "view" | "tools" | "macros" | "help" | null;

export function MobaShell({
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
  const layout = useApp((s) => s.layout);
  const multiExec = useApp((s) => s.multiExec);
  const highlight = useApp((s) => s.settings.highlightEnabled);
  const workspace = useApp((s) => s.workspace);
  const st = useApp.getState;

  const [sideMode, setSideMode] = useState<MobaSidebarMode>("sessions");
  const [openMenu, setOpenMenu] = useState<MobaMenuKey>(null);
  const [pickerTab, setPickerTab] = useState<"layouts" | "themes" | null>(null);
  const { handleToggleMaximize } = useWindowControls();

  const activeTab = tabs.find((x) => x.id === activeTabId);
  const activeSession = workspace.sessions.find((s) => s.id === activeTab?.sessionId);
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

  const recent = recentSessions(workspace);
  const sideMacros = macrosFor(workspace.macros, activeSession?.osProfile ?? null);

  const runMenuAction = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  return (
    <div className="flex h-full flex-col bg-navy-950" dir="ltr">
      {/* Row 1: Classic Desktop Menu Bar */}
      <div
        data-tauri-drag-region
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.hasAttribute("data-tauri-drag-region")) void handleToggleMaximize();
        }}
        style={{ background: "var(--pt-header-bg)", color: "var(--pt-ribbon-fg)" }}
        className="relative flex h-7 shrink-0 items-center border-b border-navy-700 pl-2 pr-0 text-[11.5px] select-none"
      >
        <div className="flex items-center gap-1.5 mr-3">
          <img src="/logo.svg" alt="NexTerm" className="h-4 w-4 shrink-0" />
          <span className="font-bold text-slate-100">NexTerm</span>
          <span className="rounded bg-accent/15 border border-accent/30 px-1 py-0.2 text-[9.5px] font-mono text-accent">
            v{APP_VERSION}
          </span>
        </div>

        {/* Classic Dropdown Menu Items */}
        <div className="relative flex items-center gap-0.5">
          {(
            [
              ["session", t("menuSession")],
              ["view", t("menuView")],
              ["tools", t("menuTools")],
              ["macros", t("menuMacros")],
              ["help", t("menuHelp")],
            ] as [MobaMenuKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setOpenMenu(openMenu === key ? null : key)}
              className={`rounded px-2 py-0.5 transition ${
                openMenu === key ? "bg-accent/20 text-accent" : "hover:bg-navy-800 hover:text-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div data-tauri-drag-region className="flex-1 h-full min-w-4" />

        <div className="flex items-center gap-1 mr-1">
          <button
            type="button"
            onClick={() => setPickerTab("layouts")}
            className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] hover:bg-navy-800/40 text-slate-200"
            title={t("uiLayoutTitle")}
          >
            <LayoutTemplate size={12} className="text-accent" /> {fa ? "قالب‌ها" : "Layouts"}
          </button>
          <button
            type="button"
            onClick={() => setPickerTab("themes")}
            className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] hover:bg-navy-800/40 text-accent font-semibold"
            title={t("themeLabel")}
          >
            <Palette size={12} /> {fa ? "تم‌های Moba" : "Moba Themes"}
          </button>
          <button
            type="button"
            className="rounded px-2 py-0.5 font-fa text-[11px] hover:bg-navy-800/40"
            onClick={() => st().updateSettings({ language: fa ? "en" : "fa" })}
            title={t("languageTitle")}
          >
            {t("language")}
          </button>
        </div>

        <WindowControlButtons variant="compact" />

        {openMenu && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpenMenu(null)} />
            <div className="absolute left-28 top-full z-50 mt-0.5 w-56 rounded border border-navy-600 bg-navy-900 p-1 shadow-2xl text-xs">
              {openMenu === "session" && (
                <>
                  <MenuItemBtn icon={<Plus size={13} />} label={t("newSession")} onClick={() => runMenuAction(() => st().openDialog("sessionEditor", { session: null, folderId: null }))} />
                  <MenuItemBtn icon={<FolderPlus size={13} />} label={t("newFolder")} onClick={() => runMenuAction(() => st().openDialog("folderEditor", { folder: null, parentId: null }))} />
                  <MenuItemBtn icon={<ArrowDownUp size={13} />} label={t("importExport")} onClick={() => runMenuAction(() => st().openDialog("importExport", "import"))} />
                  <div className="my-1 border-t border-navy-700" />
                  <MenuItemBtn icon={<Lock size={13} />} label={t("lock")} onClick={() => runMenuAction(() => void api.vaultLock())} />
                </>
              )}
              {openMenu === "view" && (
                <>
                  <MenuItemBtn icon={<Square size={13} />} label={t("layoutSingle")} onClick={() => runMenuAction(() => st().setLayout("single"))} />
                  <MenuItemBtn icon={<Columns2 size={13} />} label={t("layoutV")} onClick={() => runMenuAction(() => st().setLayout("vsplit"))} />
                  <MenuItemBtn icon={<Rows2 size={13} />} label={t("layoutH")} onClick={() => runMenuAction(() => st().setLayout("hsplit"))} />
                  <MenuItemBtn icon={<Grid2x2 size={13} />} label={t("layoutGrid")} onClick={() => runMenuAction(() => st().setLayout("grid"))} />
                  <div className="my-1 border-t border-navy-700" />
                  <MenuItemBtn icon={<Palette size={13} />} label={t("layoutQuickBtn")} onClick={() => runMenuAction(() => setPickerTab("themes"))} />
                </>
              )}
              {openMenu === "tools" && (
                <>
                  <MenuItemBtn icon={<KeyRound size={13} />} label={t("credentials")} onClick={() => runMenuAction(() => st().openDialog("credentials", true))} />
                  <MenuItemBtn icon={<Fingerprint size={13} />} label={t("hostKeys")} onClick={() => runMenuAction(() => st().openDialog("knownHosts", true))} />
                  <MenuItemBtn icon={<Archive size={13} />} label={t("backups")} onClick={() => runMenuAction(() => st().openDialog("configBackups", []))} />
                  <MenuItemBtn icon={<Settings size={13} />} label={t("settings")} onClick={() => runMenuAction(() => st().openDialog("settings", true))} />
                </>
              )}
              {openMenu === "macros" && (
                <>
                  <MenuItemBtn icon={<Zap size={13} />} label={t("macroTitle")} onClick={() => runMenuAction(() => st().openDialog("macros", true))} />
                  <MenuItemBtn icon={<Radio size={13} />} label={t("multiExec")} onClick={() => runMenuAction(() => st().setMultiExec(!multiExec))} />
                  <MenuItemBtn icon={<Highlighter size={13} />} label={t("syntaxColors" as never) || "Syntax Colors"} onClick={() => runMenuAction(() => st().openDialog("syntaxColors", true))} />
                </>
              )}
              {openMenu === "help" && (
                <MenuItemBtn icon={<Info size={13} />} label={t("aboutTitle")} onClick={() => runMenuAction(() => st().openDialog("about", true))} />
              )}
            </div>
          </>
        )}
      </div>

      {/* Row 2: MobaXterm Classic Icon-Above-Label Ribbon */}
      <div
        style={{ background: "var(--pt-ribbon-gradient)", color: "var(--pt-ribbon-fg)" }}
        className="flex h-[56px] shrink-0 items-center overflow-x-auto border-b border-navy-700 px-2 py-1 gap-1 select-none shadow-sm"
      >
        {/* Session Group */}
        <RibbonBtn
          primary
          icon={<Monitor size={19} className="text-sky-500" />}
          label={fa ? "نشست جدید" : "Session"}
          onClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}
        />
        <RibbonBtn
          icon={<FolderPlus size={18} className="text-amber-500" />}
          label={fa ? "فولدر" : "Folder"}
          onClick={() => st().openDialog("folderEditor", { folder: null, parentId: null })}
        />
        <RibbonBtn
          icon={<ArrowDownUp size={18} className="text-emerald-500" />}
          label={fa ? "ورود/انتقال" : "Import"}
          onClick={() => st().openDialog("importExport", "import")}
        />
        <RibbonDivider />

        {/* Split Modes Group */}
        <RibbonBtn
          active={layout === "single"}
          icon={<Square size={17} className="text-indigo-500" />}
          label={fa ? "تک تب" : "1 Tab"}
          onClick={() => st().setLayout("single")}
        />
        <RibbonBtn
          active={layout === "vsplit"}
          icon={<Columns2 size={17} className="text-indigo-500" />}
          label={fa ? "عمودی" : "2-Split V"}
          onClick={() => st().setLayout("vsplit")}
        />
        <RibbonBtn
          active={layout === "hsplit"}
          icon={<Rows2 size={17} className="text-indigo-500" />}
          label={fa ? "افقی" : "2-Split H"}
          onClick={() => st().setLayout("hsplit")}
        />
        <RibbonBtn
          active={layout === "grid"}
          icon={<Grid2x2 size={17} className="text-indigo-500" />}
          label={fa ? "چهار تایی" : "4-Way"}
          onClick={() => st().setLayout("grid")}
        />
        <RibbonDivider />

        {/* Terminal & Execution Group */}
        <RibbonBtn
          active={multiExec}
          icon={<Radio size={18} className={multiExec ? "text-orange-500 animate-pulse" : "text-orange-500"} />}
          label="MultiExec"
          onClick={() => st().setMultiExec(!multiExec)}
        />
        <RibbonBtn
          active={highlight}
          icon={<Highlighter size={18} className="text-teal-500" />}
          label={fa ? "هایلایت" : "Syntax"}
          onClick={() => st().updateSettings({ highlightEnabled: !highlight })}
        />
        <RibbonBtn
          icon={<Zap size={18} className="text-amber-500" />}
          label={fa ? "ماکروها" : "Macros"}
          onClick={() => st().openDialog("macros", true)}
        />
        <RibbonDivider />

        {/* Vault & Settings Group */}
        <RibbonBtn
          icon={<KeyRound size={18} className="text-yellow-500" />}
          label={t("credentials")}
          onClick={() => st().openDialog("credentials", true)}
        />
        <RibbonBtn
          icon={<Fingerprint size={18} className="text-emerald-500" />}
          label={t("hostKeys")}
          onClick={() => st().openDialog("knownHosts", true)}
        />
        <RibbonBtn
          icon={<Archive size={18} className="text-violet-500" />}
          label={t("backups")}
          onClick={() => st().openDialog("configBackups", [])}
        />
        <RibbonBtn
          icon={<Palette size={18} className="text-pink-500" />}
          label={fa ? "تم‌های رنگ" : "Themes"}
          onClick={() => setPickerTab("themes")}
        />
        <RibbonBtn
          icon={<LayoutTemplate size={18} className="text-sky-500" />}
          label={fa ? "قالب‌ها" : "Layouts"}
          onClick={() => setPickerTab("layouts")}
        />
        <RibbonBtn
          icon={<Settings size={18} className="text-slate-500" />}
          label={t("settings")}
          onClick={() => st().openDialog("settings", true)}
        />
        <RibbonBtn
          icon={<Languages size={18} className="text-blue-500" />}
          label={t("language")}
          onClick={() => st().updateSettings({ language: fa ? "en" : "fa" })}
        />
      </div>

      {/* Main Split Body */}
      <div className="flex min-h-0 flex-1">
        {/* MobaXterm Dual-Mode Left Sidebar (Sessions / SFTP / Macros) */}
        <div style={{ width: sidebarW }} className="flex shrink-0 flex-col border-r border-navy-700 bg-navy-900">
          {/* Mode Tabs Bar at Top of Moba Sidebar */}
          <div className="flex border-b border-navy-700 bg-navy-950/70 text-[11px] font-semibold">
            {(
              [
                ["sessions", <Server size={12} key="i1" />, t("sessionsTab")],
                ["sftp", <FolderOpen size={12} key="i2" />, t("sftpBrowserTab")],
                ["macros", <Zap size={12} key="i3" />, t("macrosTab")],
              ] as [MobaSidebarMode, ReactNode, string][]
            ).map(([m, icon, lbl]) => (
              <button
                key={m}
                type="button"
                onClick={() => setSideMode(m)}
                className={`flex flex-1 items-center justify-center gap-1.5 border-r last:border-r-0 border-navy-700 py-1.5 transition ${
                  sideMode === m
                    ? "bg-navy-900 text-accent border-b-2 border-b-accent"
                    : "text-slate-400 hover:bg-navy-850 hover:text-slate-200"
                }`}
              >
                {icon}
                <span>{lbl}</span>
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 flex flex-col">
            {sideMode === "sessions" && <Sidebar />}
            {sideMode === "sftp" &&
              (activeSftpTab ? (
                <SftpPanel tab={activeSftpTab} embedded />
              ) : (
                <div className={`flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-slate-400 ${fa ? "fa" : ""}`} dir={fa ? "rtl" : "ltr"}>
                  <FolderOpen size={32} className="mb-2 text-navy-500" />
                  <p className="leading-relaxed">{t("noActiveSftpSession")}</p>
                </div>
              ))}
            {sideMode === "macros" && (
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                <div className="flex items-center justify-between px-1 pb-1 border-b border-navy-700">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {t("macrosTab")} ({sideMacros.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => st().openDialog("macros", true)}
                    className="btn py-0.5 px-2 text-[10.5px]"
                  >
                    {t("edit")}
                  </button>
                </div>
                {sideMacros.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!activeTab?.connId}
                    onClick={() => st().runMacro(m)}
                    className="flex w-full items-center justify-between rounded border border-navy-700 bg-navy-850 px-2.5 py-2 text-left text-xs transition hover:border-accent/60 hover:bg-navy-800 disabled:opacity-45"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-200 truncate">{m.name}</div>
                      <div className="truncate font-mono text-[10.5px] text-slate-500">{m.command}</div>
                    </div>
                    <Play size={12} className="shrink-0 text-accent ml-2" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Resize Handle */}
        <div
          className="w-1 shrink-0 cursor-col-resize bg-transparent transition hover:bg-accent/50"
          onMouseDown={startResize}
        />

        {/* Workspace Right Canvas */}
        <main className="flex min-w-0 flex-1 flex-col bg-navy-950">
          <TabBar
            variant="mobaxterm"
            onNewTabClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}
          />
          {tabs.length ? (
            <>
              <CommandBar variant="mobaxterm" />
              <div className="min-h-0 flex-1">
                <TerminalGrid />
              </div>
            </>
          ) : (
            /* MobaXterm Classic Launchpad Home */
            <div className="flex-1 overflow-y-auto p-6" dir={fa ? "rtl" : "ltr"}>
              <div className={`mx-auto max-w-4xl space-y-5 ${fa ? "fa" : ""}`}>
                <div className="rounded-lg border border-navy-700 bg-navy-900 p-6 shadow-md">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-accent/40 bg-accent/15 text-accent">
                        <Terminal size={26} />
                      </div>
                      <div>
                        <h1 className="text-xl font-bold text-slate-100">{t("homeTitle")}</h1>
                        <p className="text-xs text-slate-400 mt-0.5">
                          MobaXterm Workstation Mode · {workspace.sessions.length} {t("sessions")}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}
                        className="btn-primary text-xs px-4 py-2"
                      >
                        <Plus size={14} /> {t("startRemoteSession")}
                      </button>
                      <button
                        type="button"
                        onClick={() => st().openDialog("importExport", "import")}
                        className="btn text-xs py-2"
                      >
                        <ArrowDownUp size={14} /> {t("homeImport")}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Classic Moba Table-Style Recent Sessions */}
                <div className="rounded-lg border border-navy-700 bg-navy-900 overflow-hidden">
                  <div className="border-b border-navy-700 bg-navy-850 px-4 py-2 text-xs font-bold text-slate-200 flex items-center justify-between">
                    <span>{t("recent")}</span>
                    <span className="font-mono text-[11px] text-slate-400">{recent.length}</span>
                  </div>
                  {recent.length ? (
                    <div className="divide-y divide-navy-800">
                      {recent.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => st().openSessions([s.id])}
                          className="flex w-full items-center justify-between px-4 py-2 text-xs hover:bg-navy-800 transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <DeviceIcon type={s.deviceType} size={14} telnet={s.protocol === "telnet"} />
                            <span className="font-semibold text-slate-100 truncate">{s.name || s.host}</span>
                            <span className="font-mono text-[11px] text-slate-400" dir="ltr">
                              {s.protocol}://{s.host}:{s.port}
                            </span>
                          </div>
                          <span className="rounded border border-navy-600 bg-navy-850 px-2 py-0.5 text-[10.5px] text-accent">
                            {t("connect")}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-slate-500">{t("recentEmpty")}</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {pickerTab && <ThemeLayoutQuickModal initialTab={pickerTab} onClose={() => setPickerTab(null)} />}
    </div>
  );
}

function RibbonBtn({
  icon,
  label,
  onClick,
  active,
  primary,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-full min-w-[52px] shrink-0 flex-col items-center justify-center gap-0.5 rounded px-2 text-[10px] font-medium transition ${
        primary
          ? "border border-accent/50 bg-accent/15 font-semibold hover:bg-accent/25"
          : active
            ? "border border-accent/60 bg-accent/15 font-semibold"
            : "border border-transparent hover:border-navy-600 hover:bg-navy-800/40"
      }`}
    >
      {icon}
      <span className="truncate max-w-[62px]">{label}</span>
    </button>
  );
}

function RibbonDivider() {
  return <div className="mx-1 h-8 w-px shrink-0 bg-navy-700" />;
}

function MenuItemBtn({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-slate-200 hover:bg-accent/15 hover:text-accent transition"
    >
      <span className="text-slate-400">{icon}</span>
      <span>{label}</span>
    </button>
  );
}
