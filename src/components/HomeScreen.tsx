import { ArrowDownUp, Clock, FolderPlus, KeyRound, Plus, Radio, ShieldCheck, Terminal, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { useLang, useT, type Key } from "../lib/i18n";
import { recentSessions } from "../lib/tree";
import { APP_VERSION } from "../lib/version";
import { useApp } from "../store/useApp";
import { DEVICE_LABELS, type DeviceType } from "../types";
import { DeviceIcon } from "./DeviceIcon";

const SHORTCUTS: [string, Key][] = [
  ["Enter", "sc_enter"],
  ["Ctrl / Shift + Click", "sc_click"],
  ["Ctrl + A", "sc_all"],
  ["Ctrl + Tab", "sc_next_tab"],
  ["Ctrl + Shift + Tab", "sc_prev_tab"],
  ["Ctrl + Shift + M", "sc_multi"],
  ["Ctrl + Shift + C / V", "sc_copy"],
  ["", "sc_middle"],
  ["F11", "sc_fs"],
  ["Esc", "sc_esc"],
];

function ago(ts: number, fa: boolean): string {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  const [n, unit] =
    s < 60 ? [s, fa ? "ثانیه" : "s"] : s < 3600 ? [Math.floor(s / 60), fa ? "دقیقه" : "min"] : s < 86400 ? [Math.floor(s / 3600), fa ? "ساعت" : "h"] : [Math.floor(s / 86400), fa ? "روز" : "d"];
  return fa ? `${n} ${unit} پیش` : `${n} ${unit} ago`;
}

export function HomeScreen() {
  const ws = useApp((s) => s.workspace);
  const creds = useApp((s) => s.credentials);
  const t = useT();
  const lang = useLang();
  const fa = lang === "fa";
  const st = useApp.getState;
  const byType = ws.sessions.reduce<Partial<Record<DeviceType, number>>>((m, s) => ((m[s.deviceType] = (m[s.deviceType] ?? 0) + 1), m), {});
  const recent = recentSessions(ws);
  const textBlock = fa ? "fa text-right" : "text-left";

  return (
    <div className="relative h-full overflow-y-auto bg-navy-950">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.10),transparent_60%)]" />
      <div className="relative mx-auto max-w-5xl px-8 py-12">
        <div className={textBlock} dir={fa ? "rtl" : "ltr"}>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[12px] text-cyan-200">
            <ShieldCheck size={13} /> {t("homeBadge")}
          </div>
          <h1 className="flex items-center gap-3 text-3xl font-semibold leading-relaxed text-slate-100">
            <span>{t("homeTitle")}</span>
            <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-cyan-300">
              v{APP_VERSION}
            </span>
          </h1>
          <p className="mt-2 w-[90%] text-[14px] leading-relaxed text-slate-300">{t("homeIntro")}</p>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4" dir={fa ? "rtl" : "ltr"}>
          <Action icon={<Plus size={18} />} title={t("newSession")} fa={fa} onClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })} />
          <Action icon={<FolderPlus size={18} />} title={t("newFolder")} fa={fa} onClick={() => st().openDialog("folderEditor", { folder: null, parentId: null })} />
          <Action icon={<ArrowDownUp size={18} />} title={t("homeImport")} sub={t("homeImportSub")} fa={fa} onClick={() => st().openDialog("importExport", "import")} />
          <Action icon={<KeyRound size={18} />} title={t("homeCreds")} sub={`${creds.length} ${t("stored")}`} fa={fa} onClick={() => st().openDialog("credentials", true)} />
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-[2fr_1fr]" dir={fa ? "rtl" : "ltr"}>
          <div className="panel p-4" dir={fa ? "rtl" : "ltr"}>
            <h3 className="mb-2.5 flex items-center gap-2 text-[13px] font-semibold text-slate-200">
              <Clock size={14} className="text-cyan-300" /> {t("recent")}
            </h3>
            {recent.length ? (
              <div className="grid gap-1 sm:grid-cols-2">
                {recent.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => st().openSessions([s.id])}
                    className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 ${fa ? "text-right" : "text-left"} transition hover:bg-navy-800`}
                    title={`${s.name} — ${s.host}`}
                  >
                    <DeviceIcon type={s.deviceType} size={14} telnet={s.protocol === "telnet"} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] text-slate-200">{s.name || s.host}</span>
                      <span className="block truncate font-mono text-[11px] text-slate-500">
                        {s.host}
                        {[s.description, s.unit, s.floor, s.role].some((x) => x?.trim())
                          ? ` (${[s.description, s.unit, s.floor, s.role].map((x) => x?.trim()).filter(Boolean).join(" / ")})`
                          : ""}
                      </span>
                    </span>
                    <span className={`shrink-0 text-[10.5px] text-slate-500 ${fa ? "fa" : ""}`}>{ago(s.lastConnectedAt ?? 0, fa)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className={`py-4 text-[12px] text-slate-500 ${fa ? "fa text-right" : ""}`}>{t("recentEmpty")}</p>
            )}
          </div>
          <div className="grid content-start gap-3" dir={fa ? "rtl" : "ltr"}>
            <Stat label={t("sessions")} value={ws.sessions.length} />
            <Stat label={t("folders")} value={ws.folders.length} />
            <Stat label={t("macros")} value={ws.macros.length} />
          </div>
        </div>

        {ws.sessions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2" dir={fa ? "rtl" : "ltr"}>
            {(Object.keys(byType) as DeviceType[]).map((d) => (
              <span key={d} className="flex items-center gap-1.5 rounded-md border border-navy-700 bg-navy-900 px-2.5 py-1 text-[12px] text-slate-300">
                <DeviceIcon type={d} size={13} /> {DEVICE_LABELS[d]} <b className="text-slate-100">{byType[d]}</b>
              </span>
            ))}
          </div>
        )}

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className={`panel p-5 ${textBlock}`} dir={fa ? "rtl" : "ltr"}>
            <h3 className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-slate-200">
              <Zap size={15} className="text-cyan-300" /> {t("shortcuts")}
            </h3>
            <ul className="space-y-2 text-[13px]">
              {SHORTCUTS.map(([k, label]) => (
                <li key={label} className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">{t(label)}</span>
                  <kbd dir="ltr" className="whitespace-nowrap rounded border border-navy-600 bg-navy-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                    {k || t("sc_middleKey")}
                  </kbd>
                </li>
              ))}
            </ul>
          </div>
          <div className={`panel p-5 text-[13px] leading-7 text-slate-400 ${textBlock}`} dir={fa ? "rtl" : "ltr"}>
            <h3 className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-slate-200">
              <Terminal size={15} className="text-cyan-300" /> {t("tips")}
            </h3>
            <p>
              <Radio size={12} className="inline text-amber-300" /> {t("tip1")}
            </p>
            <p className="mt-2">{t("tip2")}</p>
            <p className="mt-2">{t("tip3")}</p>
            <p className="mt-2">{t("tip4")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Action({ icon, title, sub, fa, onClick }: { icon: ReactNode; title: string; sub?: string; fa?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`panel group flex flex-col ${fa ? "items-start text-right" : "items-start text-left"} gap-2.5 p-4 transition hover:border-cyan-400/50 hover:shadow-glow`}
    >
      <span className="rounded-md bg-cyan-500/10 p-2 text-cyan-300 transition group-hover:bg-cyan-500/20">{icon}</span>
      <span className="text-[13px] font-semibold text-slate-100">{title}</span>
      {sub && <span className="text-[11px] text-slate-400 leading-snug">{sub}</span>}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="panel flex items-baseline justify-between px-4 py-3">
      <span className="text-[12px] uppercase tracking-wider text-slate-400">{label}</span>
      <span className="text-2xl font-semibold font-mono text-slate-100">{value}</span>
    </div>
  );
}
