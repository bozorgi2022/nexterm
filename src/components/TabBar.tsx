import { ExternalLink, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useT } from "../lib/i18n";
import { api, errorMessage } from "../lib/ipc";
import { useApp, visiblePanes } from "../store/useApp";
import { DeviceIcon, StatusDot } from "./DeviceIcon";

/** Multi-row wrapping "pill" tabs — never scrolls horizontally. Supports drag-to-detach and popout. */
export function TabBar() {
  const t = useT();
  const tabs = useApp((s) => s.tabs);
  const activeTabId = useApp((s) => s.activeTabId);
  const layout = useApp((s) => s.layout);
  const panes = useApp((s) => s.panes);
  const sessions = useApp((s) => s.workspace.sessions);
  const multiExec = useApp((s) => s.multiExec);
  const st = useApp.getState;

  const [dragState, setDragState] = useState<{
    tabId: string;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    isDetaching: boolean;
  } | null>(null);

  if (!tabs.length) return null;
  const shown = new Set(visiblePanes({ layout, panes, tabs, activeTabId }).filter(Boolean));

  const handleMouseDown = (e: React.MouseEvent, tabId: string, sessionId: string, title: string) => {
    if (e.button === 1) {
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;

    const startX = e.screenX;
    const startY = e.screenY;

    const onMouseMove = (moveEv: MouseEvent) => {
      const dy = moveEv.screenY - startY;
      const dx = moveEv.screenX - startX;
      // Detach only when dragged significantly downwards (dy > 45) or away from the tab strip
      const isDetaching = dy > 45 || (Math.abs(dy) > 40 && Math.abs(dx) > 60);
      setDragState({
        tabId,
        startX,
        startY,
        currentX: moveEv.clientX,
        currentY: moveEv.clientY,
        isDetaching,
      });
    };

    const onMouseUp = async (upEv: MouseEvent) => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      const dy = upEv.screenY - startY;
      const dx = upEv.screenX - startX;
      setDragState(null);

      // If dragged out of tab bar threshold, detach into separate window!
      if (dy > 45 || (Math.abs(dy) > 40 && Math.abs(dx) > 60)) {
        try {
          await api.detachWindow(sessionId, title, upEv.screenX - 250, upEv.screenY - 40, 1000, 650);
          // Only close tab in main window after detachment succeeded!
          st().closeTab(tabId);
        } catch (err) {
          console.error("Failed to detach tab:", err);
          st().toast("error", `خطا در باز کردن پنجره مجزا: ${errorMessage(err)}`);
        }
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const detachDirect = async (e: React.MouseEvent, tabId: string, sessionId: string, title: string) => {
    e.stopPropagation();
    try {
      await api.detachWindow(sessionId, title, undefined, undefined, 1000, 650);
      st().closeTab(tabId);
    } catch (err) {
      console.error("Failed to detach tab:", err);
      st().toast("error", `خطا در باز کردن پنجره مجزا: ${errorMessage(err)}`);
    }
  };

  return (
    <div className="flex max-h-[96px] items-center flex-wrap gap-1.5 overflow-y-auto border-b border-navy-700 bg-navy-900 px-2 py-1.5" dir="ltr">
      {dragState?.isDetaching && (
        <div
          className="pointer-events-none fixed z-50 rounded-lg border border-cyan-400 bg-navy-950/95 px-3 py-1.5 text-xs font-medium text-cyan-200 shadow-2xl backdrop-blur-md ring-1 ring-cyan-500/50 flex items-center gap-1.5"
          style={{ left: dragState.currentX + 16, top: dragState.currentY + 16 }}
        >
          <ExternalLink size={13} className="text-cyan-400 animate-pulse" />
          <span>{t("releaseToDetach") || "رها کنید تا در پنجره جداگانه باز شود"}</span>
        </div>
      )}

      <div className="flex flex-1 flex-wrap gap-1">
        {tabs.map((tab) => {
          const s = sessions.find((x) => x.id === tab.sessionId);
          const active = tab.id === activeTabId;
          const dot = tab.status === "connected" ? "connected" : tab.status === "error" ? "error" : tab.status === "closed" ? "unknown" : "connecting";
          const isDraggingThis = dragState?.tabId === tab.id;
          return (
            <div
              key={tab.id}
              onClick={() => st().activateTab(tab.id)}
              onAuxClick={(e) => e.button === 1 && st().closeTab(tab.id)}
              onMouseDown={(e) => handleMouseDown(e, tab.id, tab.sessionId, tab.title)}
              title={`${tab.title} — ${tab.statusMessage || tab.status}${tab.excluded && multiExec ? " · excluded from MultiExec" : ""}\nDrag down to detach into separate window`}
              className={`group flex h-7 max-w-[240px] cursor-pointer items-center gap-1.5 rounded-full border pl-2.5 pr-1 text-[12px] transition ${
                active
                  ? "border-cyan-400/70 bg-cyan-500/15 text-slate-100 font-medium shadow-glow"
                  : shown.has(tab.id)
                    ? "border-navy-500 bg-navy-800 text-slate-200"
                    : "border-navy-700 bg-navy-850 text-slate-400 hover:border-navy-500 hover:text-slate-200"
              } ${multiExec && tab.excluded ? "opacity-50" : ""} ${isDraggingThis && dragState?.isDetaching ? "opacity-40 scale-95 border-dashed border-cyan-400" : ""}`}
            >
              <StatusDot state={dot} />
              {s && <DeviceIcon type={s.deviceType} size={12} />}
              <span className="truncate">{tab.title}</span>

              {/* Detach / Popout Button */}
              <button
                className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-cyan-500/20 hover:text-cyan-300 transition-colors"
                onClick={(e) => detachDirect(e, tab.id, tab.sessionId, tab.title)}
                title={t("detachTab") || "باز کردن در پنجره مجزا (برای مانیتور دوم)"}
              >
                <ExternalLink size={11} />
              </button>

              {/* Close Button */}
              <button
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-red-500/20 hover:text-red-300 transition-colors"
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
