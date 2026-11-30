import { ArrowRightToLine, Copy, ExternalLink, Layers, Palette, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useT } from "../lib/i18n";
import { api, errorMessage } from "../lib/ipc";
import { useApp, visiblePanes } from "../store/useApp";
import type { Tab } from "../types";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { DeviceIcon, StatusDot } from "./DeviceIcon";
import { Modal } from "./Modal";
import { OsIcon } from "./OsIcon";

const TAB_PALETTE = [
  { name: "Cyan", value: "#06b6d4" },
  { name: "Emerald", value: "#10b981" },
  { name: "Amber", value: "#f59e0b" },
  { name: "Orange", value: "#f97316" },
  { name: "Rose", value: "#f43f5e" },
  { name: "Purple", value: "#8b5cf6" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Teal", value: "#14b8a6" },
  { name: "Pink", value: "#ec4899" },
  { name: "Indigo", value: "#6366f1" },
];

function TabColorModal({ tab, onClose }: { tab: Tab; onClose: () => void }) {
  const st = useApp.getState;
  const selectColor = (c: string | null) => {
    st().updateTab(tab.id, { color: c });
    onClose();
  };

  return (
    <Modal
      title={`تنظیم رنگ تب (Set Tab Color) — ${tab.title}`}
      icon={<Palette size={16} className="text-cyan-400" />}
      onClose={onClose}
      width="max-w-md"
      footer={
        <div className="flex w-full items-center justify-between">
          <button
            type="button"
            className="btn text-xs text-slate-400 hover:text-red-300"
            onClick={() => selectColor(null)}
          >
            حذف رنگ (Default)
          </button>
          <button type="button" className="btn" onClick={onClose}>
            بستن
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-400">یک رنگ برای متمایز کردن این تب انتخاب کنید:</p>
        <div className="grid grid-cols-5 gap-3">
          {TAB_PALETTE.map((p) => {
            const isSelected = tab.color === p.value;
            return (
              <button
                key={p.value}
                type="button"
                onClick={() => selectColor(p.value)}
                className={`group flex flex-col items-center gap-1.5 rounded-lg border p-2 transition hover:scale-105 ${
                  isSelected ? "border-white bg-navy-800 shadow-md" : "border-navy-700 bg-navy-850 hover:border-slate-500"
                }`}
              >
                <span
                  className="h-6 w-6 rounded-full shadow-inner ring-2 ring-white/10 group-hover:ring-white/40 transition"
                  style={{ backgroundColor: p.value, boxShadow: `0 0 10px ${p.value}60` }}
                />
                <span className="text-[11px] text-slate-300">{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

export type TabBarVariant = "default" | "mobaxterm" | "termius" | "securecrt" | "vertical" | "noc";

/** Multi-row wrapping or vertical/inline session tabs. Supports drag-to-detach, reorder, color, and context menu. */
export function TabBar({
  variant = "default",
  onNewTabClick,
  compact = false,
}: {
  variant?: TabBarVariant;
  onNewTabClick?: () => void;
  compact?: boolean;
}) {
  const t = useT();
  const tabs = useApp((s) => s.tabs);
  const activeTabId = useApp((s) => s.activeTabId);
  const layout = useApp((s) => s.layout);
  const panes = useApp((s) => s.panes);
  const sessions = useApp((s) => s.workspace.sessions);
  const multiExec = useApp((s) => s.multiExec);
  const st = useApp.getState;

  const [isDropTarget, setIsDropTarget] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; tab: Tab; index: number } | null>(null);
  const [colorModalTab, setColorModalTab] = useState<Tab | null>(null);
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

  const tabMenuItems = (tab: Tab, index: number): (MenuItem | "sep")[] => [
    {
      label: "Duplicate Tab / تکثیر تب",
      icon: <Copy size={13} />,
      onClick: () => {
        st().openSessions([tab.sessionId], undefined, tab.customUsername || undefined);
      },
    },
    {
      label: "Set Tab Color… / تنظیم رنگ تب",
      icon: <Palette size={13} />,
      onClick: () => {
        setColorModalTab(tab);
      },
    },
    "sep",
    {
      label: "Close Tab / بستن این تب",
      icon: <X size={13} />,
      onClick: () => {
        st().closeTab(tab.id);
      },
    },
    {
      label: "Close Other Tabs / بستن سایر تب‌ها",
      icon: <Layers size={13} />,
      disabled: tabs.length <= 1,
      onClick: () => {
        st().closeOtherTabs(tab.id);
      },
    },
    {
      label: "Close Tabs to the Right / بستن تب‌های سمت راست",
      icon: <ArrowRightToLine size={13} />,
      disabled: index >= tabs.length - 1,
      onClick: () => {
        const toClose = tabs.slice(index + 1);
        toClose.forEach((t) => st().closeTab(t.id));
      },
    },
    "sep",
    {
      label: "Close All Tabs / بستن همه تب‌ها",
      icon: <Trash2 size={13} />,
      danger: true,
      onClick: () => {
        st().closeAllTabs();
      },
    },
  ];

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

  const isVertical = variant === "vertical";
  const isInline = variant === "termius";

  const containerCls = isVertical
    ? `flex flex-col gap-1.5 rounded-xl border p-2 transition-colors select-none ${
        isDropTarget ? "border-accent bg-accent/10 ring-1 ring-accent/40" : "border-navy-700/70 bg-navy-950/50"
      }`
    : isInline
      ? `flex flex-1 min-w-0 items-center gap-1 overflow-x-auto px-1 py-0.5 select-none ${
          isDropTarget ? "ring-1 ring-accent/50 rounded-lg bg-accent/10" : ""
        }`
      : variant === "mobaxterm" || variant === "securecrt"
        ? `flex max-h-[96px] items-end flex-wrap gap-1 overflow-y-auto border-b px-2 pt-1.5 pb-0 transition-colors select-none ${
            isDropTarget ? "border-cyan-400 bg-cyan-950/40 ring-1 ring-cyan-500/50" : "border-navy-700 bg-navy-950/70"
          }`
        : variant === "noc"
          ? `flex max-h-[96px] items-center flex-wrap gap-1.5 overflow-y-auto border-b px-2.5 py-1.5 transition-colors select-none ${
              isDropTarget ? "border-accent bg-accent/15" : "border-accent/25 bg-navy-950/90"
            }`
          : `flex max-h-[96px] items-center flex-wrap gap-1.5 overflow-y-auto border-b bg-navy-900 px-2 py-1.5 transition-colors select-none ${
              isDropTarget ? "border-cyan-400 bg-cyan-950/40 ring-1 ring-cyan-500/50" : "border-navy-700"
            }`;

  return (
    <div
      className={containerCls}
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

      {isVertical && (
        <div className="flex items-center justify-between px-1 pb-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
          <span>
            {t("activeTabsVertical")} ({tabs.length})
          </span>
          {tabs.length > 1 && (
            <button
              type="button"
              onClick={() => st().closeAllTabs()}
              className="text-red-400/80 hover:text-red-300 text-[10px] flex items-center gap-1"
              title={t("closeAllTabs")}
            >
              <Trash2 size={11} />
            </button>
          )}
        </div>
      )}

      <div className={isVertical ? "flex flex-col gap-1 max-h-48 overflow-y-auto" : isInline ? "flex items-center gap-1 min-w-0" : "flex flex-1 flex-wrap gap-1 select-none"}>
        {tabs.map((tab, index) => {
          const s = sessions.find((x) => x.id === tab.sessionId);
          const active = tab.id === activeTabId;
          const dot = tab.status === "connected" ? "connected" : tab.status === "error" ? "error" : tab.status === "closed" ? "unknown" : "connecting";
          const isDraggingThis = dragState?.tabId === tab.id;

          let shapeCls = "h-7 max-w-[240px] rounded-full border pl-2.5 pr-1";
          let stateCls = active
            ? "border-cyan-400/70 bg-cyan-500/15 text-slate-100 font-medium shadow-glow"
            : shown.has(tab.id)
              ? "border-navy-500 bg-navy-800 text-slate-200"
              : "border-navy-700 bg-navy-850 text-slate-400 hover:border-navy-500 hover:text-slate-200";

          if (variant === "mobaxterm") {
            shapeCls = "h-7 max-w-[220px] rounded-t-md border border-b-0 pl-2.5 pr-1";
            stateCls = active
              ? "border-navy-600 border-t-2 border-t-accent bg-navy-900 text-slate-100 font-semibold -mb-px pb-px"
              : shown.has(tab.id)
                ? "border-navy-700 bg-navy-850 text-slate-200"
                : "border-navy-800 bg-navy-950/60 text-slate-400 hover:bg-navy-850 hover:text-slate-200";
          } else if (variant === "securecrt") {
            shapeCls = "h-6.5 max-w-[210px] rounded-t-sm border border-b-0 pl-2 pr-1";
            stateCls = active
              ? "border-navy-600 border-t-2 border-t-accent bg-navy-850 text-slate-100 font-semibold -mb-px"
              : "border-navy-700/70 bg-navy-900 text-slate-400 hover:bg-navy-850 hover:text-slate-200";
          } else if (variant === "termius") {
            shapeCls = "h-7 max-w-[190px] shrink-0 rounded-lg border pl-2.5 pr-1";
            stateCls = active
              ? "border-accent/60 bg-navy-800 text-slate-100 font-semibold shadow-sm"
              : "border-transparent bg-navy-900/50 text-slate-400 hover:bg-navy-850 hover:text-slate-200";
          } else if (variant === "vertical") {
            shapeCls = "h-8 w-full rounded-xl border px-2.5";
            stateCls = active
              ? "border-accent/60 bg-accent/15 text-slate-100 font-semibold shadow-glow"
              : "border-navy-700/60 bg-navy-900/70 text-slate-300 hover:border-navy-500 hover:bg-navy-800";
          } else if (variant === "noc") {
            shapeCls = "h-7 max-w-[230px] rounded-sm border font-mono pl-2 pr-1";
            stateCls = active
              ? "border-accent bg-accent/15 text-accent font-bold shadow-[0_0_10px_rgba(var(--pt-accent)/0.25)]"
              : "border-navy-700 bg-navy-900/80 text-slate-400 hover:border-accent/40 hover:text-slate-200";
          }

          return (
            <div
              key={tab.id}
              data-tab-index={index}
              onClick={() => st().activateTab(tab.id)}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMenu({ x: e.clientX, y: e.clientY, tab, index });
              }}
              onAuxClick={(e) => e.button === 1 && st().closeTab(tab.id)}
              onMouseDown={(e) => handleMouseDown(e, index, tab.id, tab.sessionId, tab.title)}
              title={`${tab.title} — ${tab.statusMessage || tab.status}${tab.excluded && multiExec ? " · excluded from MultiExec" : ""}\nRight-click for options · Drag to reorder · Drag down to detach`}
              style={{
                borderColor: tab.color ?? undefined,
                backgroundColor: tab.color ? (active ? `${tab.color}35` : `${tab.color}15`) : undefined,
                boxShadow: tab.color && active ? `0 0 12px ${tab.color}60` : undefined,
              }}
              className={`group flex cursor-pointer items-center gap-1.5 text-[12px] select-none transition ${shapeCls} ${
                tab.color && active ? "text-slate-100 font-semibold" : stateCls
              } ${multiExec && tab.excluded ? "opacity-50" : ""} ${isDraggingThis && dragState?.isDetaching ? "opacity-40 scale-95 border-dashed border-cyan-400" : ""}`}
            >
              {variant === "noc" && (
                <span className="text-[9.5px] font-bold opacity-75">
                  CH{String(index + 1).padStart(2, "0")}
                </span>
              )}
              <StatusDot state={dot} />
              {tab.color && (
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: tab.color, boxShadow: `0 0 6px ${tab.color}` }}
                />
              )}
              {s && <DeviceIcon type={s.deviceType} size={12} />}
              {(tab.status === "connected" || tab.detectedOs) && (
                <OsIcon os={tab.detectedOs || s?.osProfile || (s?.deviceType === "linux_server" ? "linux" : "generic")} size={13} />
              )}
              <span className="truncate flex-1 select-none pointer-events-none">{tab.title}</span>

              {/* Detach / Popout Button */}
              {!isInline && (
                <button
                  className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-cyan-500/20 hover:text-cyan-300 transition-colors"
                  onClick={(e) => detachDirect(e, tab.id, tab.sessionId, tab.title)}
                  title={t("detachTab") || "باز کردن در پنجره مجزا (برای مانیتور دوم)"}
                >
                  <ExternalLink size={11} />
                </button>
              )}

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

        {onNewTabClick && (
          <button
            type="button"
            onClick={onNewTabClick}
            className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded border border-navy-700 bg-navy-900/70 text-slate-400 hover:border-accent/50 hover:text-accent transition mb-0.5"
            title={t("newSession")}
          >
            <Plus size={12} />
          </button>
        )}
      </div>

      {/* Close All Tabs Button */}
      {!isVertical && !compact && tabs.length > 1 && (
        <button
          type="button"
          className={`ml-auto inline-flex h-7 shrink-0 items-center gap-1.5 border border-red-500/40 bg-red-500/10 px-2.5 text-[11px] font-medium text-red-300 transition hover:border-red-500/70 hover:bg-red-500/20 shadow-sm ${
            variant === "mobaxterm" || variant === "securecrt" ? "rounded mb-0.5" : variant === "noc" ? "rounded-sm" : "rounded-full"
          }`}
          onClick={() => st().closeAllTabs()}
          title={t("closeAllTabs")}
        >
          <Trash2 size={12} />
          <span className="hidden xl:inline">{t("closeAllTabs")} ({tabs.length})</span>
        </button>
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={tabMenuItems(menu.tab, menu.index)}
          onClose={() => setMenu(null)}
        />
      )}
      {colorModalTab && <TabColorModal tab={colorModalTab} onClose={() => setColorModalTab(null)} />}
    </div>
  );
}
