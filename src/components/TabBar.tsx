import { ExternalLink, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useT } from "../lib/i18n";
import { api, errorMessage } from "../lib/ipc";
import { useApp, visiblePanes } from "../store/useApp";
import { DeviceIcon, StatusDot } from "./DeviceIcon";
import { OsIcon } from "./OsIcon";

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

  const [isDropTarget, setIsDropTarget] = useState(false);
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

  const handleMouseDown = (e: React.MouseEvent, tabIndex: number, tabId: string, sessionId: string, title: string) => {
    if (e.button === 1) {
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;

    const startX = e.screenX;
    const startY = e.screenY;
    let currentIdx = tabIndex;

    const onMouseMove = (moveEv: MouseEvent) => {
      const dy = moveEv.screenY - startY;
      const dx = moveEv.screenX - startX;
      // Detach only when dragged significantly downwards (dy > 45) or away from the tab strip
      const isDetaching = dy > 45 || (Math.abs(dy) > 40 && Math.abs(dx) > 60);

      // Reorder tabs inside tab strip if not detaching and moved horizontally
      if (!isDetaching && Math.abs(dx) > 10) {
        const el = document.elementFromPoint(moveEv.clientX, moveEv.clientY);
        const targetTabEl = el?.closest("[data-tab-index]");
        if (targetTabEl) {
          const targetIdx = Number(targetTabEl.getAttribute("data-tab-index"));
          if (!isNaN(targetIdx) && targetIdx !== currentIdx) {
            st().reorderTabs(currentIdx, targetIdx);
            currentIdx = targetIdx;
          }
        }
      }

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
          const tabObj = tabs.find((t) => t.id === tabId);
          const currentConnId = tabObj?.connId ?? null;
          await api.detachWindow(sessionId, title, currentConnId, upEv.screenX - 250, upEv.screenY - 40, 1000, 650);
          // Preserve live connection so it seamlessly transfers to popout window
          st().closeTab(tabId, true);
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
      const tabObj = tabs.find((t) => t.id === tabId);
      const currentConnId = tabObj?.connId ?? null;
      await api.detachWindow(sessionId, title, currentConnId, undefined, undefined, 1000, 650);
      st().closeTab(tabId, true);
    } catch (err) {
      console.error("Failed to detach tab:", err);
      st().toast("error", `خطا در باز کردن پنجره مجزا: ${errorMessage(err)}`);
    }
  };

  return (
    <div
      className={`flex max-h-[96px] items-center flex-wrap gap-1.5 overflow-y-auto border-b bg-navy-900 px-2 py-1.5 transition-colors select-none ${
        isDropTarget ? "border-cyan-400 bg-cyan-950/40 ring-1 ring-cyan-500/50" : "border-navy-700"
      }`}
      dir="ltr"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setIsDropTarget(true);
      }}
      onDragLeave={() => setIsDropTarget(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDropTarget(false);
        const data = e.dataTransfer.getData("text/plain") || e.dataTransfer.getData("application/x-nexterm-tab");
        if (data && data.includes("nexterm-attach:")) {
          const payload = data.replace("nexterm-attach:", "").trim();
          const [sId, cId] = payload.split(":");
          if (sId) {
            st().openSessions([sId], cId || undefined);
            void api.emitEvent("close-popout", { sessionId: sId });
          }
        }
      }}
    >
      {dragState?.isDetaching && (
        <div
          className="pointer-events-none fixed z-50 rounded-lg border border-cyan-400 bg-navy-950/95 px-3 py-1.5 text-xs font-medium text-cyan-200 shadow-2xl backdrop-blur-md ring-1 ring-cyan-500/50 flex items-center gap-1.5"
          style={{ left: dragState.currentX + 16, top: dragState.currentY + 16 }}
        >
          <ExternalLink size={13} className="text-cyan-400 animate-pulse" />
          <span>{t("releaseToDetach") || "رها کنید تا در پنجره جداگانه باز شود"}</span>
        </div>
      )}

      <div className="flex flex-1 flex-wrap gap-1 select-none">
        {tabs.map((tab, index) => {
          const s = sessions.find((x) => x.id === tab.sessionId);
          const active = tab.id === activeTabId;
          const dot = tab.status === "connected" ? "connected" : tab.status === "error" ? "error" : tab.status === "closed" ? "unknown" : "connecting";
          const isDraggingThis = dragState?.tabId === tab.id;
          return (
            <div
              key={tab.id}
              data-tab-index={index}
              onClick={() => st().activateTab(tab.id)}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onAuxClick={(e) => e.button === 1 && st().closeTab(tab.id)}
              onMouseDown={(e) => handleMouseDown(e, index, tab.id, tab.sessionId, tab.title)}
              title={`${tab.title} — ${tab.statusMessage || tab.status}${tab.excluded && multiExec ? " · excluded from MultiExec" : ""}\nDrag to reorder · Drag down to detach`}
              className={`group flex h-7 max-w-[240px] cursor-pointer items-center gap-1.5 rounded-full border pl-2.5 pr-1 text-[12px] select-none transition ${
                active
                  ? "border-cyan-400/70 bg-cyan-500/15 text-slate-100 font-medium shadow-glow"
                  : shown.has(tab.id)
                    ? "border-navy-500 bg-navy-800 text-slate-200"
                    : "border-navy-700 bg-navy-850 text-slate-400 hover:border-navy-500 hover:text-slate-200"
              } ${multiExec && tab.excluded ? "opacity-50" : ""} ${isDraggingThis && dragState?.isDetaching ? "opacity-40 scale-95 border-dashed border-cyan-400" : ""}`}
            >
              <StatusDot state={dot} />
              {s && <DeviceIcon type={s.deviceType} size={12} />}
              {(tab.status === "connected" || tab.detectedOs) && (
                <OsIcon os={tab.detectedOs || s?.osProfile || (s?.deviceType === "linux_server" ? "linux" : "generic")} size={13} />
              )}
              <span className="truncate select-none pointer-events-none">{tab.title}</span>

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
