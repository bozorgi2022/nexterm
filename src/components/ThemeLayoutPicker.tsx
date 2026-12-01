import { Check, LayoutTemplate, Palette, Sparkles, Type, X } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { ENGLISH_FONTS, PERSIAN_FONTS, TERMINAL_FONTS } from "../lib/fonts";
import { UI_LAYOUTS, getLayoutDef } from "../lib/layouts";
import { useT } from "../lib/i18n";
import { THEMES, getThemesForLayout, getTheme, type ThemeDef } from "../lib/themes";
import { useApp } from "../store/useApp";
import type { UiLayoutId } from "../types";
import { Toggle } from "./Modal";

/** Miniature architectural diagram depicting the structural arrangement of each UI layout. */
export function LayoutWireframe({ id, active }: { id: UiLayoutId; active?: boolean }) {
  const stroke = active ? "rgb(var(--pt-accent))" : "rgb(var(--pt-navy-500))";
  const panel = active ? "rgb(var(--pt-accent) / 0.16)" : "rgb(var(--pt-navy-800))";
  const accent = "rgb(var(--pt-accent))";
  const muted = "rgb(var(--pt-navy-700))";

  return (
    <svg viewBox="0 0 120 74" className="w-full h-auto rounded border border-navy-700/80 bg-navy-950/90" aria-hidden="true">
      {id === "nexterm" && (
        <>
          <rect x="4" y="4" width="112" height="9" rx="2" fill={panel} stroke={stroke} strokeWidth="1" />
          <rect x="4" y="15" width="112" height="7" rx="2" fill={muted} />
          <rect x="8" y="16.5" width="22" height="4" rx="2" fill={accent} />
          <rect x="33" y="16.5" width="20" height="4" rx="2" fill={panel} />
          <rect x="4" y="24" width="28" height="46" rx="2" fill={panel} stroke={stroke} strokeWidth="0.8" />
          <rect x="34" y="24" width="82" height="7" rx="1.5" fill={muted} />
          <rect x="34" y="33" width="82" height="37" rx="2" fill={muted} opacity="0.5" />
        </>
      )}
      {id === "mobaxterm" && (
        <>
          <rect x="4" y="4" width="112" height="6" rx="1" fill={muted} />
          <rect x="4" y="11" width="112" height="12" rx="1" fill={panel} stroke={stroke} strokeWidth="1" />
          {[8, 21, 34, 48, 61, 74, 88].map((x) => (
            <rect key={x} x={x} y="13" width="9" height="8" rx="1.5" fill={x === 8 ? accent : muted} />
          ))}
          <rect x="4" y="25" width="8" height="45" rx="1" fill={accent} opacity="0.65" />
          <rect x="13" y="25" width="25" height="45" rx="1" fill={panel} stroke={stroke} strokeWidth="0.8" />
          <rect x="40" y="25" width="24" height="6" rx="1" fill={accent} />
          <rect x="66" y="25" width="22" height="6" rx="1" fill={muted} />
          <rect x="40" y="31" width="76" height="39" rx="1" fill={muted} opacity="0.55" />
        </>
      )}
      {id === "termius" && (
        <>
          <rect x="4" y="4" width="12" height="66" rx="3" fill={panel} stroke={stroke} strokeWidth="1" />
          <circle cx="10" cy="12" r="3" fill={accent} />
          <circle cx="10" cy="22" r="2.5" fill={muted} />
          <circle cx="10" cy="31" r="2.5" fill={muted} />
          <rect x="18" y="4" width="98" height="10" rx="3" fill={muted} />
          <rect x="22" y="6.5" width="24" height="5" rx="2.5" fill={accent} />
          <rect x="49" y="6.5" width="22" height="5" rx="2.5" fill={panel} />
          <rect x="18" y="17" width="22" height="53" rx="3" fill={panel} opacity="0.7" />
          <rect x="43" y="17" width="35" height="24" rx="3" fill={panel} stroke={stroke} strokeWidth="0.7" />
          <rect x="81" y="17" width="35" height="24" rx="3" fill={panel} stroke={stroke} strokeWidth="0.7" />
          <rect x="43" y="44" width="73" height="26" rx="3" fill={muted} opacity="0.5" />
        </>
      )}
      {id === "securecrt" && (
        <>
          <rect x="4" y="4" width="112" height="10" rx="1" fill={panel} stroke={stroke} strokeWidth="0.9" />
          <rect x="4" y="16" width="80" height="7" rx="1" fill={muted} />
          <rect x="6" y="17.5" width="20" height="4.5" rx="0.5" fill={accent} />
          <rect x="4" y="24" width="80" height="36" rx="1" fill={muted} opacity="0.55" />
          <rect x="4" y="62" width="80" height="8" rx="1" fill={panel} stroke={stroke} strokeWidth="0.8" />
          {[7, 23, 39, 55].map((x) => (
            <rect key={x} x={x} y="64" width="13" height="4" rx="0.8" fill={x === 7 ? accent : muted} />
          ))}
          <rect x="86" y="16" width="30" height="54" rx="1" fill={panel} stroke={stroke} strokeWidth="1" />
        </>
      )}
      {id === "bento-arc" && (
        <>
          <rect x="4" y="4" width="112" height="10" rx="4" fill={panel} stroke={stroke} strokeWidth="0.8" />
          <rect x="38" y="6.5" width="44" height="5" rx="2.5" fill={accent} opacity="0.8" />
          <rect x="4" y="17" width="32" height="53" rx="5" fill={panel} stroke={stroke} strokeWidth="1" />
          <rect x="8" y="21" width="24" height="5.5" rx="2.5" fill={accent} />
          <rect x="8" y="28.5" width="24" height="5.5" rx="2.5" fill={muted} />
          <line x1="8" y1="37" x2="32" y2="37" stroke={stroke} strokeWidth="0.6" />
          <rect x="8" y="40" width="24" height="25" rx="2" fill={muted} opacity="0.6" />
          <rect x="39" y="17" width="77" height="53" rx="5" fill={muted} opacity="0.45" stroke={stroke} strokeWidth="0.8" />
        </>
      )}
      {id === "noc-deck" && (
        <>
          <rect x="4" y="4" width="112" height="10" rx="1.5" fill={panel} stroke={stroke} strokeWidth="1" />
          <circle cx="11" cy="9" r="2" fill={accent} />
          <rect x="16" y="7" width="28" height="4" rx="1" fill={accent} opacity="0.45" />
          <rect x="48" y="7" width="20" height="4" rx="1" fill={muted} />
          <rect x="4" y="16" width="54" height="21" rx="1.5" fill={muted} opacity="0.55" stroke={stroke} strokeWidth="0.8" />
          <rect x="62" y="16" width="54" height="21" rx="1.5" fill={muted} opacity="0.55" stroke={stroke} strokeWidth="0.8" />
          <rect x="4" y="39" width="112" height="19" rx="1.5" fill={muted} opacity="0.4" />
          <rect x="24" y="61" width="72" height="9" rx="4.5" fill={panel} stroke={accent} strokeWidth="1" />
          {[32, 43, 54, 65, 76, 86].map((cx) => (
            <circle key={cx} cx={cx} cy="65.5" r="2.3" fill={cx === 54 ? accent : muted} />
          ))}
        </>
      )}
    </svg>
  );
}

/** Miniature 3-surface visual preview of a Theme (Chrome/Ribbon + Sidebar + Live Terminal colors). */
export function ThemePreviewMini({ th }: { th: ThemeDef }) {
  const outerBg = th.chrome?.canvasGradient ?? th.preview.bg;
  const headerBg = th.chrome?.ribbonBg ?? th.chrome?.headerBg ?? th.preview.surface;
  return (
    <div
      className="h-14 w-full overflow-hidden rounded-md border flex flex-col p-1 gap-0.5 shadow-inner"
      style={{ background: outerBg, borderColor: th.preview.border }}
      dir="ltr"
    >
      {/* Mini Toolbar / Ribbon */}
      <div
        className="h-2.5 w-full rounded-[2px] flex items-center justify-between px-1"
        style={{ background: th.chrome?.ribbonGradient ?? headerBg }}
      >
        <div className="flex items-center gap-0.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: th.preview.accent }} />
          <span className="h-1 w-4 rounded-sm opacity-60" style={{ backgroundColor: th.chrome?.ribbonFg ?? th.preview.text }} />
        </div>
        <span className="h-1 w-2.5 rounded-sm" style={{ backgroundColor: th.preview.accent }} />
      </div>

      {/* Mini Body: Sidebar + Terminal */}
      <div className="flex flex-1 min-h-0 gap-0.5">
        <div
          className="w-[30%] rounded-[2px] p-1 flex flex-col justify-between"
          style={{ backgroundColor: th.preview.surface }}
        >
          <div className="space-y-0.5">
            <div className="h-1 w-full rounded-sm opacity-80" style={{ backgroundColor: th.preview.accent }} />
            <div className="h-1 w-4/5 rounded-sm opacity-40" style={{ backgroundColor: th.preview.text }} />
            <div className="h-1 w-3/4 rounded-sm opacity-40" style={{ backgroundColor: th.preview.text }} />
          </div>
        </div>

        <div
          className="flex-1 rounded-[2px] p-1 font-mono text-[8px] leading-none flex flex-col justify-center gap-0.5"
          style={{ backgroundColor: th.terminal.background, color: th.terminal.foreground }}
        >
          <div className="flex items-center gap-1">
            <span style={{ color: th.preview.accent }} className="font-bold">&gt;_</span>
            <span className="h-1 w-8 rounded-sm opacity-75" style={{ backgroundColor: th.terminal.foreground }} />
          </div>
          <div className="h-1 w-12 rounded-sm opacity-45" style={{ backgroundColor: th.terminal.green }} />
        </div>
      </div>
    </div>
  );
}

export function ThemeLayoutButton({
  compact = false,
}: {
  compact?: boolean;
}) {
  const [openTab, setOpenTab] = useState<"layouts" | "themes" | null>(null);
  const t = useT();
  const lang = useApp((s) => s.settings.language ?? "fa");
  const activeLayout = useApp((s) => s.settings.uiLayout ?? "nexterm");
  const activeTheme = useApp((s) => s.settings.theme ?? "navy");
  const curLayout = getLayoutDef(activeLayout);
  const curTheme = getTheme(activeTheme);

  if (compact) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpenTab("themes")}
          className="icon-btn relative"
          title={`${t("layoutQuickBtn")} (${lang === "fa" ? curLayout.nameFa : curLayout.name} · ${lang === "fa" ? curTheme.nameFa : curTheme.name})`}
        >
          <Palette size={14} className="text-accent shrink-0" />
        </button>
        {openTab && <ThemeLayoutQuickModal initialTab={openTab} onClose={() => setOpenTab(null)} />}
      </>
    );
  }

  return (
    <>
      <div className="flex items-center rounded-lg border border-navy-700/80 bg-navy-900/80 p-0.5 text-[11px]">
        <button
          type="button"
          onClick={() => setOpenTab("layouts")}
          className="flex items-center gap-1 rounded-md px-2 py-0.5 text-slate-200 hover:bg-navy-800 hover:text-accent transition"
          title={t("uiLayoutTitle")}
        >
          <LayoutTemplate size={12} className="text-accent shrink-0" />
          <span className="max-w-[95px] truncate font-medium">
            {lang === "fa" ? curLayout.badgeFa : curLayout.badge}
          </span>
        </button>
        <div className="mx-0.5 h-3.5 w-px bg-navy-700" />
        <button
          type="button"
          onClick={() => setOpenTab("themes")}
          className="flex items-center gap-1 rounded-md px-2 py-0.5 text-slate-300 hover:bg-navy-800 hover:text-slate-100 transition"
          title={`${t("themeLabel")}: ${lang === "fa" ? curTheme.nameFa : curTheme.name}`}
        >
          <Palette size={12} className="text-accent shrink-0" />
          <span
            className="h-2.5 w-2.5 rounded-full shrink-0 border border-white/30"
            style={{ backgroundColor: curTheme.preview.accent }}
          />
        </button>
      </div>

      {openTab && <ThemeLayoutQuickModal initialTab={openTab} onClose={() => setOpenTab(null)} />}
    </>
  );
}

export function ThemeLayoutQuickModal({
  onClose,
  initialTab = "themes",
}: {
  onClose: () => void;
  initialTab?: "layouts" | "themes" | "fonts";
}) {
  const t = useT();
  const settings = useApp((s) => s.settings);
  const lang = settings.language ?? "fa";
  const fa = lang === "fa";
  const activeLayout = settings.uiLayout ?? "nexterm";
  const activeTheme = settings.theme ?? "navy";
  const [tab, setTab] = useState<"layouts" | "themes" | "fonts">(initialTab);
  const [showAllThemes, setShowAllThemes] = useState(false);
  const st = useApp.getState;

  const displayedThemes = showAllThemes ? THEMES : getThemesForLayout(activeLayout);
  const darkList = displayedThemes.filter((x) => x.mode === "dark");
  const lightList = displayedThemes.filter((x) => x.mode === "light");
  const curLayout = getLayoutDef(activeLayout);
  const curTheme = getTheme(activeTheme);

  const modal = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-navy-600 bg-navy-900 shadow-2xl ${fa ? "fa" : ""}`}
        dir={fa ? "rtl" : "ltr"}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-navy-700 px-5 py-3.5 bg-navy-950/60">
          <div className="flex items-center gap-2.5">
            <Sparkles size={18} className="text-accent" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">{t("layoutQuickBtn")}</h2>
              <p className="text-[11px] text-slate-400">
                {fa
                  ? `${curLayout.nameFa} · تم فعال: ${curTheme.nameFa}`
                  : `${curLayout.name} · Active: ${curTheme.name}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-navy-700 bg-navy-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTab("layouts")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                  tab === "layouts" ? "bg-accent text-[rgb(var(--pt-btn-primary-text))]" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <LayoutTemplate size={13} />
                <span>{fa ? "قالب‌ها (۶)" : "Layouts (6)"}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("themes")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                  tab === "themes" ? "bg-accent text-[rgb(var(--pt-btn-primary-text))]" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Palette size={13} />
                <span>
                  {fa
                    ? `تم‌های ${curLayout.badgeFa} (${getThemesForLayout(activeLayout).length})`
                    : `${curLayout.badge} Themes (${getThemesForLayout(activeLayout).length})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTab("fonts")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
                  tab === "fonts" ? "bg-accent text-[rgb(var(--pt-btn-primary-text))]" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Type size={13} />
                <span>{fa ? "فونت و نمایش" : "Fonts & Display"}</span>
              </button>
            </div>
            <button type="button" onClick={onClose} className="icon-btn">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === "layouts" && (
            <>
              <p className="text-xs text-slate-400 leading-relaxed">{t("uiLayoutDesc")}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {UI_LAYOUTS.map((lay) => {
                  const isActive = activeLayout === lay.id;
                  const layoutThemesCount = getThemesForLayout(lay.id).length;
                  return (
                    <button
                      key={lay.id}
                      type="button"
                      onClick={() => void st().updateSettings({ uiLayout: lay.id })}
                      className={`group flex flex-col rounded-xl border p-3 transition ${fa ? "text-right" : "text-left"} ${
                        isActive
                          ? "border-accent bg-accent/10 ring-1 ring-accent/40 shadow-glow"
                          : "border-navy-700 bg-navy-850 hover:border-navy-500 hover:bg-navy-800"
                      }`}
                    >
                      <LayoutWireframe id={lay.id} active={isActive} />
                      <div className="mt-2.5 flex items-center justify-between gap-2 w-full">
                        <span className="text-[13px] font-bold text-slate-100">
                          {fa ? lay.nameFa : lay.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isActive ? "bg-accent text-[rgb(var(--pt-btn-primary-text))]" : "bg-navy-800 text-slate-400"
                          }`}
                        >
                          {fa ? lay.badgeFa : lay.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400 flex-1">
                        {fa ? lay.descFa : lay.desc}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-navy-700/70 w-full">
                        <div className="flex flex-wrap gap-1">
                          {(fa ? lay.highlightsFa : lay.highlights).slice(0, 3).map((h) => (
                            <span key={h} className="rounded bg-navy-900/90 px-1.5 py-0.5 text-[9.5px] text-slate-300 border border-navy-700/80">
                              {h}
                            </span>
                          ))}
                        </div>
                        <span className="text-[10px] font-mono text-accent">
                          {layoutThemesCount} {fa ? "تم" : "themes"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {tab === "themes" && (
            <div className="space-y-4">
              {/* Layout Filter Chips inside Themes tab so user sees clearly which layout's 10 themes are active */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-navy-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  {UI_LAYOUTS.map((lay) => {
                    const isSel = !showAllThemes && activeLayout === lay.id;
                    return (
                      <button
                        key={lay.id}
                        type="button"
                        onClick={() => {
                          setShowAllThemes(false);
                          void st().updateSettings({ uiLayout: lay.id });
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                          isSel
                            ? "border-accent bg-accent/15 text-accent font-semibold"
                            : "border-navy-700 bg-navy-850 text-slate-400 hover:border-navy-500 hover:text-slate-200"
                        }`}
                      >
                        {fa ? lay.badgeFa : lay.badge} ({getThemesForLayout(lay.id).length})
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllThemes(!showAllThemes)}
                  className={`btn text-[11px] py-1 ${showAllThemes ? "border-accent text-accent" : ""}`}
                >
                  {showAllThemes ? t("showLayoutThemesOnly") : `${t("showAllThemes")} (${THEMES.length})`}
                </button>
              </div>

              {darkList.length > 0 && (
                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {t("darkThemes")} ({darkList.length})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {darkList.map((th) => {
                      const active = activeTheme === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => void st().updateSettings({ theme: th.id })}
                          className={`flex flex-col rounded-lg border p-2 transition ${fa ? "text-right" : "text-left"} ${
                            active
                              ? "border-accent bg-accent/10 ring-1 ring-accent/40 shadow-glow"
                              : "border-navy-700 bg-navy-850 hover:border-navy-500"
                          }`}
                        >
                          <ThemePreviewMini th={th} />
                          <div className="mt-2 flex items-center justify-between gap-1 w-full">
                            <span className="truncate text-[11.5px] font-semibold text-slate-100">
                              {fa ? th.nameFa : th.name}
                            </span>
                            {active && <Check size={13} className="shrink-0 text-accent" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {lightList.length > 0 && (
                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {t("lightThemes")} ({lightList.length})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {lightList.map((th) => {
                      const active = activeTheme === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => void st().updateSettings({ theme: th.id })}
                          className={`flex flex-col rounded-lg border p-2 transition ${fa ? "text-right" : "text-left"} ${
                            active
                              ? "border-accent bg-accent/10 ring-1 ring-accent/40 shadow-glow"
                              : "border-navy-700 bg-navy-850 hover:border-navy-500"
                          }`}
                        >
                          <ThemePreviewMini th={th} />
                          <div className="mt-2 flex items-center justify-between gap-1 w-full">
                            <span className="truncate text-[11.5px] font-semibold text-slate-100">
                              {fa ? th.nameFa : th.name}
                            </span>
                            {active && <Check size={13} className="shrink-0 text-accent" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "fonts" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Persian Font & Size */}
                <div className="space-y-2.5 rounded-lg border border-navy-700/80 bg-navy-950/50 p-3.5" dir="rtl">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-slate-200">{t("persianFontLabel")}</span>
                    <span className="font-mono text-[11px] text-accent font-bold" dir="ltr">{settings.fontSizeFa ?? 13}px</span>
                  </div>

                  <select
                    className="input cursor-pointer"
                    value={settings.fontFa ?? "Vazirmatn"}
                    onChange={(e) => st().updateSettings({ fontFa: e.target.value })}
                  >
                    {PERSIAN_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">{t("persianFontSize")}</label>
                    <div className="flex items-center gap-2" dir="ltr">
                      <input
                        type="range"
                        min={11}
                        max={20}
                        step={1}
                        value={settings.fontSizeFa ?? 13}
                        onChange={(e) => st().updateSettings({ fontSizeFa: Number(e.target.value) })}
                        className="flex-1 accent-cyan-400 h-1.5 bg-navy-700 rounded-lg cursor-pointer"
                      />
                      <input
                        type="number"
                        min={11}
                        max={20}
                        value={settings.fontSizeFa ?? 13}
                        onChange={(e) => st().updateSettings({ fontSizeFa: Math.min(20, Math.max(11, Number(e.target.value))) })}
                        className="input w-16 text-center py-1 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div
                    className="rounded-md border border-navy-700/80 bg-navy-900/80 p-2.5 text-slate-200 transition-all select-none"
                    style={{
                      fontFamily: PERSIAN_FONTS.find((f) => f.id === (settings.fontFa ?? "Vazirmatn"))?.fontFamily,
                      fontSize: `${settings.fontSizeFa ?? 13}px`,
                    }}
                  >
                    {t("persianPreviewText")}
                  </div>
                </div>

                {/* English Font & Size */}
                <div className="space-y-2.5 rounded-lg border border-navy-700/80 bg-navy-950/50 p-3.5" dir="ltr">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-slate-200">{t("englishFontLabel")}</span>
                    <span className="font-mono text-[11px] text-accent font-bold">{settings.fontSizeEn ?? 13}px</span>
                  </div>

                  <select
                    className="input cursor-pointer"
                    value={settings.fontEn ?? "Inter"}
                    onChange={(e) => st().updateSettings({ fontEn: e.target.value })}
                  >
                    {ENGLISH_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400">{t("englishFontSize")}</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={11}
                        max={20}
                        step={1}
                        value={settings.fontSizeEn ?? 13}
                        onChange={(e) => st().updateSettings({ fontSizeEn: Number(e.target.value) })}
                        className="flex-1 accent-cyan-400 h-1.5 bg-navy-700 rounded-lg cursor-pointer"
                      />
                      <input
                        type="number"
                        min={11}
                        max={20}
                        value={settings.fontSizeEn ?? 13}
                        onChange={(e) => st().updateSettings({ fontSizeEn: Math.min(20, Math.max(11, Number(e.target.value))) })}
                        className="input w-16 text-center py-1 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div
                    className="rounded-md border border-navy-700/80 bg-navy-900/80 p-2.5 text-slate-200 transition-all select-none"
                    style={{
                      fontFamily: ENGLISH_FONTS.find((f) => f.id === (settings.fontEn ?? "Inter"))?.fontFamily,
                      fontSize: `${settings.fontSizeEn ?? 13}px`,
                    }}
                  >
                    {t("englishPreviewText")}
                  </div>
                </div>
              </div>

              {/* Terminal Font Family & Size */}
              <div className="rounded-lg border border-navy-700/80 bg-navy-950/50 p-3.5 space-y-2.5" dir="ltr">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-slate-200">{t("terminalFontLabel")}</span>
                  <span className="font-mono text-[11px] text-emerald-400 font-bold">{settings.fontSize ?? 14}px</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    className="input cursor-pointer font-mono text-xs"
                    value={settings.terminalFont ?? "JetBrains Mono"}
                    onChange={(e) => st().updateSettings({ terminalFont: e.target.value })}
                  >
                    {TERMINAL_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={10}
                      max={28}
                      step={1}
                      value={settings.fontSize ?? 14}
                      onChange={(e) => st().updateSettings({ fontSize: Number(e.target.value) })}
                      className="flex-1 accent-emerald-400 h-1.5 bg-navy-700 rounded-lg cursor-pointer"
                    />
                    <input
                      type="number"
                      min={10}
                      max={28}
                      value={settings.fontSize ?? 14}
                      onChange={(e) => st().updateSettings({ fontSize: Math.min(28, Math.max(10, Number(e.target.value))) })}
                      className="input w-16 text-center py-1 text-xs font-mono"
                    />
                  </div>
                </div>

                <div
                  className="rounded-md border border-navy-700/80 bg-navy-950/90 p-2.5 text-emerald-300 font-mono select-none"
                  style={{
                    fontFamily: TERMINAL_FONTS.find((f) => f.id === (settings.terminalFont ?? "JetBrains Mono"))?.fontFamily,
                    fontSize: `${settings.fontSize ?? 14}px`,
                  }}
                >
                  # ssh cisco-core-01 &middot; 10.0.0.1:22 [AES-256-GCM] up 14d 6h
                </div>
              </div>

              {/* Visual Display Options (Syntax Highlighting & Watermark) */}
              <div className="rounded-lg border border-navy-700/80 bg-navy-950/50 p-3.5 space-y-2">
                <div className="text-[12px] font-semibold text-slate-200 mb-1">
                  {fa ? "تنظیمات نمایشی ترمینال" : "Terminal Display Options"}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Toggle
                    checked={settings.highlightEnabled}
                    onChange={(v) => st().updateSettings({ highlightEnabled: v })}
                    label={fa ? "رنگ‌آمیزی زنده خروجی ترمینال (Syntax Highlighting)" : "Live syntax highlighting"}
                    hint={fa ? "نمایش رنگی IPها، خطاها، وضعیت پورت‌ها و دستورات شبکه" : "Colorize IPs, errors, interface states, and network output"}
                  />
                  <button
                    type="button"
                    className="btn py-1.5 px-2.5 text-xs flex items-center gap-1.5 text-slate-200 hover:text-cyan-300 shrink-0"
                    onClick={() => {
                      onClose();
                      st().openDialog("syntaxColors", true);
                    }}
                  >
                    <Palette size={13} />
                    <span>{fa ? "شخصی‌سازی رنگ‌های Syntax" : "Syntax Colors"}</span>
                  </button>
                </div>
                <Toggle
                  checked={settings.watermarkEnabled}
                  onChange={(v) => st().updateSettings({ watermarkEnabled: v })}
                  label={t("watermarkToggle")}
                  hint={t("watermarkHelp")}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
