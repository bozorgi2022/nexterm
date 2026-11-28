import {
  Archive,
  ArrowDownUp,
  Check,
  Columns2,
  Fingerprint,
  Grid2x2,
  Highlighter,
  KeyRound,
  Languages,
  Lock,
  Maximize,
  Minimize,
  Palette,
  Radio,
  Rows2,
  Settings,
  Square,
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

  useEffect(() => {
    void api.isFullscreen().then(setFullscreen);
  }, []);
  const toggleFs = async () => {
    await api.setFullscreen(!fullscreen);
    setFullscreen(await api.isFullscreen());
  };
  useEffect(() => {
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
        if (e.shiftKey) {
          st().prevTab();
        } else {
          st().nextTab();
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  return (
    <header className="flex h-11 shrink-0 items-center gap-1 border-b border-navy-700 bg-navy-950 px-3" dir="ltr">
      <div className="mr-3 flex items-center gap-2">
        <img src="/logo.svg" alt="NexTerm" className="h-5 w-5 shrink-0" />
        <span className="text-[14px] font-bold tracking-tight text-slate-100">
          Nex<span className="text-cyan-400">Term</span>
        </span>
        <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 border border-cyan-500/25">
          v{APP_VERSION}
        </span>
      </div>

      <button className="btn-ghost" onClick={() => st().openDialog("importExport", "import")} title={t("importExport")}>
        <ArrowDownUp size={14} /> {t("importExport")}
      </button>
      <button className="btn-ghost" onClick={() => st().openDialog("credentials", true)} title={t("credentials")}>
        <KeyRound size={14} /> {t("credentials")}
      </button>
      <button className="btn-ghost" onClick={() => st().openDialog("knownHosts", true)} title="TOFU">
        <Fingerprint size={14} /> {t("hostKeys")}
      </button>
      <button className="btn-ghost" onClick={() => st().openDialog("configBackups", [])} title="Configuration backups & diff">
        <Archive size={14} /> {t("backups")}
      </button>

      <div className="flex-1" />

      <div className="flex items-center gap-0.5 rounded-lg border border-navy-700 bg-navy-900 p-0.5">
        {LAYOUTS.map(({ id, Icon, label }) => (
          <button key={id} data-layout={id} className={`icon-btn ${layout === id ? "icon-btn-active" : ""}`} title={t(label)} onClick={() => st().setLayout(id)}>
            <Icon size={15} />
          </button>
        ))}
      </div>
      <button
        data-testid="multiexec"
        className={`btn ml-1 ${multiExec ? "border-amber-400/60 bg-amber-500/15 text-amber-200" : ""}`}
        onClick={() => st().setMultiExec(!multiExec)}
        title="MultiExec (Ctrl+Shift+M)"
      >
        <Radio size={13} /> {t("multiExec")}
      </button>
      <button
        className={`icon-btn ${highlight ? "icon-btn-active" : ""}`}
        onClick={() => st().updateSettings({ highlightEnabled: !highlight })}
        title={highlight ? t("highlightOn") : t("highlightOff")}
      >
        <Highlighter size={15} />
      </button>
      <button className="btn-ghost px-1.5 font-fa" onClick={() => st().updateSettings({ language: lang === "fa" ? "en" : "fa" })} title={t("languageTitle")}>
        <Languages size={14} /> {t("language")}
      </button>
      <div className="relative">
        <button
          className={`icon-btn ${themeOpen ? "icon-btn-active" : ""}`}
          onClick={() => setThemeOpen(!themeOpen)}
          title={t("themeLabel")}
        >
          <Palette size={15} />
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
        {fullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
      </button>
      <button className="icon-btn" onClick={() => st().openDialog("settings", true)} title={t("settings")}>
        <Settings size={15} />
      </button>
      <button className="icon-btn hover:text-amber-300" onClick={() => api.vaultLock()} title={t("lock")}>
        <Lock size={15} />
      </button>
    </header>
  );
}
