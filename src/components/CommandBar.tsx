import { Radio, Settings2, Terminal, Zap } from "lucide-react";
import { macrosFor } from "../lib/macros";
import { useT } from "../lib/i18n";
import { useApp } from "../store/useApp";
import { OS_LABELS } from "../types";

export type CommandBarVariant = "default" | "mobaxterm" | "termius" | "securecrt" | "bento" | "noc";

/** Quick-command / Macro bar adapted structurally to each UI layout template. */
export function CommandBar({ variant = "default" }: { variant?: CommandBarVariant }) {
  const tabs = useApp((s) => s.tabs);
  const activeTabId = useApp((s) => s.activeTabId);
  const sessions = useApp((s) => s.workspace.sessions);
  const macros = useApp((s) => s.workspace.macros);
  const multiExec = useApp((s) => s.multiExec);
  const st = useApp.getState;
  const t = useT();
  const active = tabs.find((t) => t.id === activeTabId);
  const session = sessions.find((s) => s.id === active?.sessionId);
  const os = session?.osProfile ?? null;
  const list = macrosFor(macros, os);
  const targets = tabs.filter((t) => t.connId && !t.excluded && t.status === "connected").length;

  const isBottomButtonBar = variant === "securecrt";

  const wrapperCls = isBottomButtonBar
    ? "flex min-h-[38px] items-center gap-2 border-t border-navy-700 bg-navy-900 px-2.5 py-1.5"
    : variant === "termius"
      ? "flex min-h-[36px] items-center gap-2 border-b border-navy-700/70 bg-navy-900/60 px-3 py-1.5"
      : variant === "bento"
        ? "flex min-h-[36px] items-center gap-2 border-b border-navy-700/60 bg-navy-900/50 px-3 py-1.5 backdrop-blur"
        : variant === "noc"
          ? "flex min-h-[34px] items-center gap-2 border-b border-accent/25 bg-navy-950/90 px-2.5 py-1"
          : "flex min-h-[34px] items-center gap-2 border-b border-navy-700 bg-navy-900/80 px-2 py-1";

  const btnCls =
    variant === "securecrt"
      ? "rounded-sm border border-navy-600 border-b-2 border-b-accent/70 bg-navy-800 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-200 shadow-sm transition hover:bg-navy-700 hover:border-b-accent active:translate-y-px disabled:opacity-40"
      : variant === "termius"
        ? "rounded-full border border-navy-600/80 bg-navy-850 px-3 py-0.5 font-mono text-[11px] text-slate-200 transition hover:border-accent/70 hover:bg-accent/15 hover:text-accent disabled:opacity-40"
        : variant === "bento"
          ? "rounded-lg border border-navy-600/60 bg-navy-800/80 px-2.5 py-0.5 font-mono text-[11px] text-slate-200 transition hover:border-accent/60 hover:bg-accent/15 disabled:opacity-40"
          : variant === "noc"
            ? "rounded-sm border border-accent/35 bg-navy-900 px-2 py-0.5 font-mono text-[10.5px] text-accent transition hover:bg-accent/20 hover:border-accent disabled:opacity-40"
            : "rounded border border-navy-600 bg-navy-800 px-2 py-0.5 font-mono text-[11px] text-slate-300 transition hover:border-cyan-400/60 hover:text-cyan-200 disabled:opacity-40";

  return (
    <div className={wrapperCls} dir="ltr">
      {multiExec ? (
        <span className="flex shrink-0 items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/40">
          <Radio size={12} className="animate-pulse" /> MultiExec → {targets} terminal{targets === 1 ? "" : "s"}
        </span>
      ) : (
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-slate-400">
          {variant === "termius" ? (
            <Terminal size={12} className="text-accent" />
          ) : (
            <Zap size={12} className="text-cyan-400" />
          )}
          <span>
            {variant === "termius" ? t("snippetsTitle") : os ? OS_LABELS[os] : t("quickCommands")}
          </span>
        </span>
      )}
      <div className="flex flex-1 flex-wrap gap-1.5">
        {list.map((m) => (
          <button
            key={m.id}
            className={btnCls}
            title={m.command}
            disabled={!active?.connId}
            onClick={() => st().runMacro(m)}
          >
            {variant === "noc" && <span className="opacity-60 mr-1">&gt;</span>}
            {m.name}
          </button>
        ))}
        {!list.length && <span className="text-[11px] text-slate-600">{t("noMacros")}</span>}
      </div>
      <button className="icon-btn h-6 w-6 shrink-0" title={t("editMacros")} onClick={() => st().openDialog("macros", true)}>
        <Settings2 size={13} />
      </button>
    </div>
  );
}
