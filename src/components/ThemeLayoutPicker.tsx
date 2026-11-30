import { Check, LayoutTemplate, Palette, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { UI_LAYOUTS, getLayoutDef } from "../lib/layouts";
import { useT } from "../lib/i18n";
import { THEMES, getThemesForLayout, getTheme } from "../lib/themes";
import { useApp } from "../store/useApp";
import type { UiLayoutId } from "../types";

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
          {/* Menu strip + double ribbon */}
          <rect x="4" y="4" width="112" height="6" rx="1" fill={muted} />
          <rect x="4" y="11" width="112" height="12" rx="1" fill={panel} stroke={stroke} strokeWidth="1" />
          {[8, 21, 34, 48, 61, 74, 88].map((x) => (
            <rect key={x} x={x} y="13" width="9" height="8" rx="1.5" fill={x === 8 ? accent : muted} />
          ))}
          {/* Left SFTP/Session mode bar + sidebar */}
          <rect x="4" y="25" width="8" height="45" rx="1" fill={accent} opacity="0.65" />
          <rect x="13" y="25" width="25" height="45" rx="1" fill={panel} stroke={stroke} strokeWidth="0.8" />
          {/* Desktop tabs + workspace */}
          <rect x="40" y="25" width="24" height="6" rx="1" fill={accent} />
          <rect x="66" y="25" width="22" height="6" rx="1" fill={muted} />
          <rect x="40" y="31" width="76" height="39" rx="1" fill={muted} opacity="0.55" />
        </>
      )}
      {id === "termius" && (
        <>
          {/* Far-left icon rail */}
          <rect x="4" y="4" width="12" height="66" rx="3" fill={panel} stroke={stroke} strokeWidth="1" />
          <circle cx="10" cy="12" r="3" fill={accent} />
          <circle cx="10" cy="22" r="2.5" fill={muted} />
          <circle cx="10" cy="31" r="2.5" fill={muted} />
          {/* Unified top bar + pill tabs */}
          <rect x="18" y="4" width="98" height="10" rx="3" fill={muted} />
          <rect x="22" y="6.5" width="24" height="5" rx="2.5" fill={accent} />
          <rect x="49" y="6.5" width="22" height="5" rx="2.5" fill={panel} />
          {/* Hosts grid / Workspace */}
          <rect x="18" y="17" width="22" height="53" rx="3" fill={panel} opacity="0.7" />
          <rect x="43" y="17" width="35" height="24" rx="3" fill={panel} stroke={stroke} strokeWidth="0.7" />
          <rect x="81" y="17" width="35" height="24" rx="3" fill={panel} stroke={stroke} strokeWidth="0.7" />
          <rect x="43" y="44" width="73" height="26" rx="3" fill={muted} opacity="0.5" />
        </>
      )}
      {id === "securecrt" && (
        <>
          {/* Top menu/toolbar */}
          <rect x="4" y="4" width="112" height="10" rx="1" fill={panel} stroke={stroke} strokeWidth="0.9" />
          {/* Main left/center terminal */}
          <rect x="4" y="16" width="80" height="7" rx="1" fill={muted} />
          <rect x="6" y="17.5" width="20" height="4.5" rx="0.5" fill={accent} />
          <rect x="4" y="24" width="80" height="36" rx="1" fill={muted} opacity="0.55" />
          {/* Bottom Button Bar */}
          <rect x="4" y="62" width="80" height="8" rx="1" fill={panel} stroke={stroke} strokeWidth="0.8" />
          {[7, 23, 39, 55].map((x) => (
            <rect key={x} x={x} y="64" width="13" height="4" rx="0.8" fill={x === 7 ? accent : muted} />
          ))}
          {/* Right-side Session Manager */}
          <rect x="86" y="16" width="30" height="54" rx="1" fill={panel} stroke={stroke} strokeWidth="1" />
        </>
      )}
      {id === "bento-arc" && (
        <>
          {/* Top Spotlight floating bar */}
          <rect x="4" y="4" width="112" height="10" rx="4" fill={panel} stroke={stroke} strokeWidth="0.8" />
          <rect x="38" y="6.5" width="44" height="5" rx="2.5" fill={accent} opacity="0.8" />
          {/* Floating sidebar island with vertical tabs on top + tree below */}
          <rect x="4" y="17" width="32" height="53" rx="5" fill={panel} stroke={stroke} strokeWidth="1" />
          <rect x="8" y="21" width="24" height="5.5" rx="2.5" fill={accent} />
          <rect x="8" y="28.5" width="24" height="5.5" rx="2.5" fill={muted} />
          <line x1="8" y1="37" x2="32" y2="37" stroke={stroke} strokeWidth="0.6" />
          <rect x="8" y="40" width="24" height="25" rx="2" fill={muted} opacity="0.6" />
          {/* Floating Bento Workspace */}
          <rect x="39" y="17" width="77" height="53" rx="5" fill={muted} opacity="0.45" stroke={stroke} strokeWidth="0.8" />
        </>
      )}
      {id === "noc-deck" && (
        <>
          {/* HUD Ticker Header */}
          <rect x="4" y="4" width="112" height="10" rx="1.5" fill={panel} stroke={stroke} strokeWidth="1" />
          <circle cx="11" cy="9" r="2" fill={accent} />
          <rect x="16" y="7" width="28" height="4" rx="1" fill={accent} opacity="0.45" />
          <rect x="48" y="7" width="20" height="4" rx="1" fill={muted} />
          {/* Matrix Grid with Corner brackets */}
          <rect x="4" y="16" width="54" height="21" rx="1.5" fill={muted} opacity="0.55" stroke={stroke} strokeWidth="0.8" />
          <rect x="62" y="16" width="54" height="21" rx="1.5" fill={muted} opacity="0.55" stroke={stroke} strokeWidth="0.8" />
          <rect x="4" y="39" width="112" height="19" rx="1.5" fill={muted} opacity="0.4" />
          {/* Bottom Floating Command Dock */}
          <rect x="24" y="61" width="72" height="9" rx="4.5" fill={panel} stroke={accent} strokeWidth="1" />
          {[32, 43, 54, 65, 76, 86].map((cx) => (
            <circle key={cx} cx={cx} cy="65.5" r="2.3" fill={cx === 54 ? accent : muted} />
          ))}
        </>
      )}
    </svg>
  );
}

export function ThemeLayoutButton({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const lang = useApp((s) => s.settings.language ?? "fa");
  const activeLayout = useApp((s) => s.settings.uiLayout ?? "nexterm");
  const activeTheme = useApp((s) => s.settings.theme ?? "navy");
  const curLayout = getLayoutDef(activeLayout);
  const curTheme = getTheme(activeTheme);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          compact
            ? "icon-btn relative"
            : "btn-ghost text-xs border border-navy-700/70 bg-navy-900/70 px-2 py-1"
        }
        title={`${t("layoutQuickBtn")} (${lang === "fa" ? curLayout.nameFa : curLayout.name})`}
      >
        <Palette size={compact ? 14 : 13} className="text-accent shrink-0" />
        {!compact && (
          <span className="max-w-[110px] truncate text-[11px]">
            {lang === "fa" ? curLayout.badgeFa : curLayout.badge}
          </span>
        )}
        <span
          className="h-2 w-2 rounded-full shrink-0 border border-white/25"
          style={{ backgroundColor: curTheme.preview.accent }}
        />
      </button>

      {open && <ThemeLayoutQuickModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function ThemeLayoutQuickModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.settings.language ?? "fa");
  const fa = lang === "fa";
  const activeLayout = useApp((s) => s.settings.uiLayout ?? "nexterm");
  const activeTheme = useApp((s) => s.settings.theme ?? "navy");
  const [tab, setTab] = useState<"layouts" | "themes">("layouts");
  const [showAllThemes, setShowAllThemes] = useState(false);
  const st = useApp.getState;

  const displayedThemes = showAllThemes ? THEMES : getThemesForLayout(activeLayout);
  const darkList = displayedThemes.filter((x) => x.mode === "dark");
  const lightList = displayedThemes.filter((x) => x.mode === "light");
  const curLayout = getLayoutDef(activeLayout);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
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
                {fa ? `${curLayout.nameFa} · ${displayedThemes.length} تم` : `${curLayout.name} · ${displayedThemes.length} themes`}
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
                <span>{fa ? `تم‌های رنگ (${getThemesForLayout(activeLayout).length})` : `Color Themes (${getThemesForLayout(activeLayout).length})`}</span>
              </button>
            </div>
            <button type="button" onClick={onClose} className="icon-btn">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === "layouts" ? (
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
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-300">
                  {t("themesForLayout")}:{" "}
                  <span className="text-accent">{fa ? curLayout.nameFa : curLayout.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllThemes(!showAllThemes)}
                  className="btn text-[11px] py-1"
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
                          className={`flex flex-col rounded-lg border p-2.5 transition ${fa ? "text-right" : "text-left"} ${
                            active
                              ? "border-accent bg-accent/10 ring-1 ring-accent/40"
                              : "border-navy-700 bg-navy-850 hover:border-navy-500"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="truncate text-xs font-semibold text-slate-100">
                              {fa ? th.nameFa : th.name}
                            </span>
                            {active && <Check size={13} className="shrink-0 text-accent" />}
                          </div>
                          <div className="mt-2 flex items-center gap-1.5">
                            <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: th.preview.bg }} />
                            <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: th.preview.surface }} />
                            <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: th.preview.accent }} />
                            <span className="h-4 w-4 rounded-full border border-white/20" style={{ backgroundColor: th.preview.text }} />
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
                          className={`flex flex-col rounded-lg border p-2.5 transition ${fa ? "text-right" : "text-left"} ${
                            active
                              ? "border-accent bg-accent/10 ring-1 ring-accent/40"
                              : "border-navy-700 bg-navy-850 hover:border-navy-500"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="truncate text-xs font-semibold text-slate-100">
                              {fa ? th.nameFa : th.name}
                            </span>
                            {active && <Check size={13} className="shrink-0 text-accent" />}
                          </div>
                          <div className="mt-2 flex items-center gap-1.5">
                            <span className="h-4 w-4 rounded-full border border-black/20" style={{ backgroundColor: th.preview.bg }} />
                            <span className="h-4 w-4 rounded-full border border-black/20" style={{ backgroundColor: th.preview.surface }} />
                            <span className="h-4 w-4 rounded-full border border-black/20" style={{ backgroundColor: th.preview.accent }} />
                            <span className="h-4 w-4 rounded-full border border-black/20" style={{ backgroundColor: th.preview.text }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
