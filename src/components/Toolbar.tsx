import {
  Archive,
  ArrowDownUp,
  ChevronDown,
  Fingerprint,
  Highlighter,
  Info,
  KeyRound,
  Languages,
  Lock,
  Maximize,
  Minimize,
  Radio,
  Settings,
} from "lucide-react";
import { useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { APP_VERSION } from "../lib/version";
import { useApp } from "../store/useApp";
import { useWindowControls } from "../hooks/useWindowControls";
import { SplitControls, WindowControlButtons } from "./ChromeControls";
import { ThemeLayoutButton } from "./ThemeLayoutPicker";

export function Toolbar() {
  const multiExec = useApp((s) => s.multiExec);
  const highlight = useApp((s) => s.settings.highlightEnabled);
  const lang = useApp((s) => s.settings.language ?? "fa");
  const t = useT();
  const st = useApp.getState;
  const { fullscreen, toggleFs, handleToggleMaximize } = useWindowControls();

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
        <SplitControls />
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
        <ThemeLayoutButton />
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
      <WindowControlButtons />
    </header>
  );
}
