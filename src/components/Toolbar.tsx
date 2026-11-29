import {
  Archive,
  ArrowDownUp,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Fingerprint,
  Grid2x2,
  Highlighter,
  Info,
  KeyRound,
  Languages,
  Lock,
  Maximize,
  Minimize,
  Minus,
  Palette,
  Radio,
  Rows2,
  Settings,
  Square,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useT, type Key } from "../lib/i18n";
import { api } from "../lib/ipc";
import { THEMES } from "../lib/themes";
import { APP_VERSION } from "../lib/version";
import { useApp } from "../store/useApp";
import type { Layout } from "../types";

const LAYOUTS: { id: Layout; Icon: typeof Square; label: Key }[] = [
  { id: "single", Icon: Square, label: "layoutSingle" },
  { id: "vsplit", Icon: Columns2, label: "layoutV" },
  { id: "hsplit", Icon: Rows2, label: "layoutH" },
  { id: "grid", Icon: Grid2x2, label: "layoutGrid" },
];

export function Toolbar() {
  const layout = useApp((s) => s.layout);
  const multiExec = useApp((s) => s.multiExec);
  const highlight = useApp((s) => s.settings.highlightEnabled);
  const lang = useApp((s) => s.settings.language ?? "fa");
  const currentTheme = useApp((s) => s.settings.theme || "navy");
  const t = useT();
  const st = useApp.getState;
  const [fullscreen, setFullscreen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(true);

  useEffect(() => {
    void api.isFullscreen().then(setFullscreen);
    void api.isWindowMaximized().then(setIsMaximized);
    const handleResize = () => {
      void api.isWindowMaximized().then(setIsMaximized);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const toggleFs = async () => {
    await api.setFullscreen(!fullscreen);
    setFullscreen(await api.isFullscreen());
  };

  const handleToggleMaximize = async () => {
    const max = await api.toggleMaximizeWindow();
    setIsMaximized(max);
  };

  useEffect(() => {
    let lastTabSwitch = 0;
    let lastTabClose = 0;
    const h = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        void toggleFs();
      }
      if (e.ctrlKey && e.shiftKey && e.code === "KeyM") {
        e.preventDefault();
        st().setMultiExec(!st().multiExec);
      }
      if (e.ctrlKey && (e.code === "Tab" || e.key === "Tab")) {
        e.preventDefault();
        const now = Date.now();
        if (now - lastTabSwitch < 120) return;
        lastTabSwitch = now;
        if (e.shiftKey) {
          st().prevTab();
        } else {
          st().nextTab();
        }
      }
      if ((e.ctrlKey || e.metaKey) && (e.code === "KeyW" || e.key === "w" || e.key === "W") && !e.shiftKey && !e.altKey) {
        const hasOpenDialog = Object.values(st().dialogs).some(Boolean) || st().prompts.length > 0;
        if (!hasOpenDialog) {
          e.preventDefault();
          const now = Date.now();
          if (now - lastTabClose < 150) return;
          lastTabClose = now;
          const activeTabId = st().activeTabId;
          if (activeTabId) {
            st().closeTab(activeTabId);
          }
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [fullscreen]);

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.hasAttribute("data-tauri-drag-region") || target.tagName === "HEADER") {
          void handleToggleMaximize();
        }
      }}
      className="flex h-10 shrink-0 select-none items-center border-b border-navy-700/80 bg-navy-950 pl-3 pr-0 text-slate-300"
      dir="ltr"
    >
      {/* Branding / Title */}
      <button
        type="button"
        onClick={() => st().openDialog("about", true)}
        className="mr-3 flex items-center gap-2 cursor-pointer hover:opacity-85 transition-opacity rounded py-0.5 px-1 -ml-1 hover:bg-navy-850"
        title={t("aboutTitle")}
      >
        <img src="/logo.svg" alt="NexTerm" className="h-5 w-5 shrink-0 pointer-events-none" />
        <span className="text-[13px] font-bold tracking-tight text-slate-100 pointer-events-none">
          Nex<span className="text-cyan-400">Term</span>
        </span>
        <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 border border-cyan-500/25 pointer-events-none">
          v{APP_VERSION}
        </span>
      </button>

      {/* Primary Action Buttons */}
      <div className="flex items-center gap-0.5">
        <button className="btn-ghost text-xs" onClick={() => st().openDialog("importExport", "import")} title={t("importExport")}>
          <ArrowDownUp size={13} /> {t("importExport")}
        </button>
        <button className="btn-ghost text-xs" onClick={() => st().openDialog("credentials", true)} title={t("credentials")}>
          <KeyRound size={13} /> {t("credentials")}
        </button>
        <button className="btn-ghost text-xs" onClick={() => st().openDialog("knownHosts", true)} title="TOFU">
          <Fingerprint size={13} /> {t("hostKeys")}
        </button>
        <button className="btn-ghost text-xs" onClick={() => st().openDialog("configBackups", [])} title="Configuration backups & diff">
          <Archive size={13} /> {t("backups")}
        </button>
      </div>

      {/* Drag Region spacer */}
      <div data-tauri-drag-region className="flex-1 h-full min-w-4" />

      {/* Secondary Controls */}
      <div className="flex items-center gap-1">
        <div className="flex items-center gap-0.5 rounded-lg border border-navy-700 bg-navy-900 p-0.5">
          {LAYOUTS.map(({ id, Icon, label }) => (
            <button key={id} data-layout={id} className={`icon-btn ${layout === id ? "icon-btn-active" : ""}`} title={t(label)} onClick={() => st().setLayout(id)}>
              <Icon size={14} />
            </button>
          ))}
        </div>
        <button
          data-testid="multiexec"
          className={`btn ml-1 py-1 text-xs ${multiExec ? "border-amber-400/60 bg-amber-500/15 text-amber-200" : ""}`}
          onClick={() => st().setMultiExec(!multiExec)}
          title="MultiExec (Ctrl+Shift+M)"
        >
          <Radio size={12} /> {t("multiExec")}
        </button>
        <div className="flex items-center">
          <button
            className={`icon-btn ${highlight ? "icon-btn-active" : ""}`}
            onClick={() => st().updateSettings({ highlightEnabled: !highlight })}
            onContextMenu={(e) => {
              e.preventDefault();
              st().openDialog("syntaxColors", true);
            }}
            title={highlight ? `${t("highlightOn")} (کلیک راست یا فلش: تنظیم رنگ‌ها)` : `${t("highlightOff")} (کلیک راست یا فلش: تنظیم رنگ‌ها)`}
          >
            <Highlighter size={14} />
          </button>
          <button
            className="icon-btn -ml-1 h-6 w-3 px-0.5 text-slate-400 hover:text-cyan-300"
            onClick={() => st().openDialog("syntaxColors", true)}
            title={lang === "fa" ? "تنظیم رنگ‌های هایلایت" : "Customize Syntax Colors"}
          >
            <ChevronDown size={10} />
          </button>
        </div>
        <button className="btn-ghost px-1.5 font-fa text-xs" onClick={() => st().updateSettings({ language: lang === "fa" ? "en" : "fa" })} title={t("languageTitle")}>
          <Languages size={13} /> {t("language")}
        </button>
        <div className="relative">
          <button
            className={`icon-btn ${themeOpen ? "icon-btn-active" : ""}`}
            onClick={() => setThemeOpen(!themeOpen)}
            title={t("themeLabel")}
          >
            <Palette size={14} />
          </button>
          {themeOpen && (
            <div
              className="fixed inset-0 z-40"
              onClick={() => setThemeOpen(false)}
            />
          )}
          {themeOpen && (
            <div className="absolute right-0 top-full z-50 mt-1 w-64 rounded-lg border border-navy-700 bg-navy-900 p-2 shadow-xl">
              <div className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t("themeLabel")}
              </div>
              <div className="max-h-72 space-y-1 overflow-y-auto">
                {THEMES.map((th) => {
                  const active = currentTheme === th.id;
                  return (
                    <button
                      key={th.id}
                      onClick={() => {
                        void st().updateSettings({ theme: th.id });
                        setThemeOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs transition ${
                        active ? "bg-cyan-500/15 text-cyan-200" : "text-slate-300 hover:bg-navy-800"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/20 shadow-sm"
                          style={{ backgroundColor: th.preview.accent }}
                        />
                        <span>{lang === "fa" ? th.nameFa : th.name}</span>
                      </div>
                      {active && <Check size={13} className="text-cyan-300" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <button className="icon-btn" onClick={toggleFs} title={t("fullscreen")}>
          {fullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
        </button>
        <button className="icon-btn" onClick={() => st().openDialog("about", true)} title={t("about")}>
          <Info size={14} />
        </button>
        <button className="icon-btn" onClick={() => st().openDialog("settings", true)} title={t("settings")}>
          <Settings size={14} />
        </button>
        <button className="icon-btn hover:text-amber-300" onClick={() => api.vaultLock()} title={t("lock")}>
          <Lock size={14} />
        </button>
      </div>

      {/* Separator before window controls */}
      <div className="mx-1 h-4 w-px bg-navy-700/80" />

      {/* Native-style Title Bar Window Controls */}
      <div className="flex h-full items-center">
        <button
          type="button"
          onClick={() => void api.minimizeWindow()}
          className="flex h-full items-center justify-center px-3.5 text-slate-400 hover:bg-navy-800 hover:text-slate-100 active:bg-navy-700 transition-colors"
          title="Minimize"
        >
          <Minus size={13} />
        </button>
        <button
          type="button"
          onClick={handleToggleMaximize}
          className="flex h-full items-center justify-center px-3.5 text-slate-400 hover:bg-navy-800 hover:text-slate-100 active:bg-navy-700 transition-colors"
          title={isMaximized ? "Restore" : "Maximize"}
        >
          {isMaximized ? <Copy size={11} className="rotate-90" /> : <Square size={11} />}
        </button>
        <button
          type="button"
          onClick={() => void api.closeCurrentWindow()}
          className="flex h-full items-center justify-center px-4 text-slate-400 hover:bg-red-600 hover:text-white active:bg-red-700 transition-colors"
          title="Close"
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
}
