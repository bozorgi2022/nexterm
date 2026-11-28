import { Trash2, X } from "lucide-react";
import { useT } from "../lib/i18n";
import { useApp, visiblePanes } from "../store/useApp";
import { DeviceIcon, StatusDot } from "./DeviceIcon";

/** Multi-row wrapping "pill" tabs — never scrolls horizontally. */
export function TabBar() {
  const t = useT();
  const tabs = useApp((s) => s.tabs);
  const activeTabId = useApp((s) => s.activeTabId);
  const layout = useApp((s) => s.layout);
  const panes = useApp((s) => s.panes);
  const sessions = useApp((s) => s.workspace.sessions);
  const multiExec = useApp((s) => s.multiExec);
  const st = useApp.getState;
  if (!tabs.length) return null;
  const shown = new Set(visiblePanes({ layout, panes, tabs, activeTabId }).filter(Boolean));

  return (
    <div className="flex max-h-[96px] items-center flex-wrap gap-1.5 overflow-y-auto border-b border-navy-700 bg-navy-900 px-2 py-1.5" dir="ltr">
      <div className="flex flex-1 flex-wrap gap-1">
        {tabs.map((tab) => {
          const s = sessions.find((x) => x.id === tab.sessionId);
          const active = tab.id === activeTabId;
          const dot = tab.status === "connected" ? "connected" : tab.status === "error" ? "error" : tab.status === "closed" ? "unknown" : "connecting";
          return (
            <div
              key={tab.id}
              onClick={() => st().activateTab(tab.id)}
              onAuxClick={(e) => e.button === 1 && st().closeTab(tab.id)}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              title={`${tab.title} — ${tab.statusMessage || tab.status}${tab.excluded && multiExec ? " · excluded from MultiExec" : ""}`}
              className={`group flex h-7 max-w-[220px] cursor-pointer items-center gap-1.5 rounded-full border pl-2.5 pr-1 text-[12px] transition ${
                active
                  ? "border-cyan-400/70 bg-cyan-500/15 text-slate-100 font-medium shadow-glow"
                  : shown.has(tab.id)
                    ? "border-navy-500 bg-navy-800 text-slate-200"
                    : "border-navy-700 bg-navy-850 text-slate-400 hover:border-navy-500 hover:text-slate-200"
              } ${multiExec && tab.excluded ? "opacity-50" : ""}`}
            >
              <StatusDot state={dot} />
              {s && <DeviceIcon type={s.deviceType} size={12} />}
              <span className="truncate">{tab.title}</span>
              <button
                className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-red-500/20 hover:text-red-300"
                onClick={(e) => {
                  e.stopPropagation();
                  st().closeTab(tab.id);
                }}
                title="Close (middle-click)"
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Close All Tabs Button */}
      {tabs.length > 1 && (
        <button
          type="button"
          className="ml-auto inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/10 px-3 text-[11px] font-medium text-red-300 transition hover:border-red-500/70 hover:bg-red-500/20 shadow-sm"
          onClick={() => st().closeAllTabs()}
          title={t("closeAllTabs")}
        >
          <Trash2 size={12} />
          <span>{t("closeAllTabs")} ({tabs.length})</span>
        </button>
      )}
    </div>
  );
}
