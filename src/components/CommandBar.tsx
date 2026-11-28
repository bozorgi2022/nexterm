import { Radio, Settings2, Zap } from "lucide-react";
import { macrosFor } from "../lib/macros";
import { useT } from "../lib/i18n";
import { useApp } from "../store/useApp";
import { OS_LABELS } from "../types";

/** Quick-command buttons for the active tab's OS profile + MultiExec status. */
export function CommandBar() {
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

  return (
    <div className="flex min-h-[34px] items-center gap-2 border-b border-navy-700 bg-navy-900/80 px-2 py-1" dir="ltr">
      {multiExec ? (
        <span className="flex shrink-0 items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/40">
          <Radio size={12} className="animate-pulse" /> MultiExec → {targets} terminal{targets === 1 ? "" : "s"}
        </span>
      ) : (
        <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-500">
          <Zap size={12} className="text-cyan-400" /> {os ? OS_LABELS[os] : t("quickCommands")}
        </span>
      )}
      <div className="flex flex-1 flex-wrap gap-1">
        {list.map((m) => (
          <button
            key={m.id}
            className="rounded border border-navy-600 bg-navy-800 px-2 py-0.5 font-mono text-[11px] text-slate-300 transition hover:border-cyan-400/60 hover:text-cyan-200 disabled:opacity-40"
            title={m.command}
            disabled={!active?.connId}
            onClick={() => st().runMacro(m)}
          >
            {m.name}
          </button>
        ))}
        {!list.length && <span className="text-[11px] text-slate-600">{t("noMacros")}</span>}
      </div>
      <button className="icon-btn h-6 w-6" title={t("editMacros")} onClick={() => st().openDialog("macros", true)}>
        <Settings2 size={13} />
      </button>
    </div>
  );
}
