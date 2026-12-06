import { CircleDot, FileText, FolderTree, RotateCw, Users, UserX, X } from "lucide-react";
import { memo, useEffect, useState } from "react";
import { api, errorMessage } from "../lib/ipc";
import { sessionLabel } from "../lib/search";
import { paneCount, useApp, visiblePanes } from "../store/useApp";
import type { Layout, Tab } from "../types";
import { DeviceIcon, StatusDot } from "./DeviceIcon";
import { OsIcon } from "./OsIcon";
import { SessionStatusBar } from "./SessionStatusBar";
import { SftpPanel } from "./SftpPanel";
import { TerminalView } from "./TerminalView";

const TEMPLATES: Record<Layout, { cols: string; rows: string; areas: string }> = {
  single: { cols: "1fr", rows: "1fr", areas: '"p0"' },
  vsplit: { cols: "1fr 1fr", rows: "1fr", areas: '"p0 p1"' },
  hsplit: { cols: "1fr", rows: "1fr 1fr", areas: '"p0" "p1"' },
  grid: { cols: "1fr 1fr", rows: "1fr 1fr", areas: '"p0 p1" "p2 p3"' },
};

export function TerminalGrid() {
  const tabs = useApp((s) => s.tabs);
  const layout = useApp((s) => s.layout);
  const panes = useApp((s) => s.panes);
  const activeTabId = useApp((s) => s.activeTabId);
  const focusedPane = useApp((s) => s.focusedPane);
  const multiExec = useApp((s) => s.multiExec);
  const vis = visiblePanes({ layout, panes, tabs, activeTabId });
  const n = paneCount(layout);
  const t = TEMPLATES[layout];
  const isMultiGrid = multiExec && tabs.length > 1;

  // Progressively reveal newly visible MultiExec panes (2 per animation frame).
  // Crucially, on the exact first render where `isMultiGrid` flips true,
  // `revealState.active` is still false so `effectiveRevealed === 0`: ZERO hidden
  // `display: none` xterm subtrees flip to `display: block` on frame 0, keeping the
  // MultiExec button click 100% instantaneous (< 5ms) even with 20+ open servers!
  const [revealState, setRevealState] = useState<{ active: boolean; count: number }>({
    active: false,
    count: 0,
  });
  const effectiveRevealed = !isMultiGrid ? 0 : revealState.active ? revealState.count : 0;

  useEffect(() => {
    if (!isMultiGrid) {
      setRevealState({ active: false, count: 0 });
      return;
    }
    let rafId: number | null = null;
    let cur = 0;
    const step = () => {
      cur = Math.min(tabs.length, cur + 2);
      setRevealState({ active: true, count: cur });
      if (cur < tabs.length) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isMultiGrid, tabs.length]);

  const count = tabs.length;
  const multiCols = count <= 2 ? count : count <= 4 ? 2 : count <= 9 ? 3 : 4;
  const multiRows = Math.ceil(count / multiCols);
  const scrollableMulti = isMultiGrid && count > 9;
  const compactStatus = isMultiGrid && count > 4;

  // IMPORTANT: Always keep ONE unified <div> with the EXACT same child slots
  // `[tabs.map(...), emptySlots]` whether `isMultiGrid` is true or false.
  // Returning two different JSX shapes causes React to unmount & dispose every
  // xterm.js Terminal and re-attach all SSH connections on every MultiExec toggle!
  return (
    <div
      className={`grid h-full min-h-0 w-full bg-navy-950 ${
        isMultiGrid ? "gap-1.5 p-1.5" : "gap-1 p-1"
      } ${scrollableMulti ? "overflow-y-auto" : ""}`}
      style={
        isMultiGrid
          ? scrollableMulti
            ? {
                gridTemplateColumns: `repeat(${multiCols}, minmax(0, 1fr))`,
                gridAutoRows: "minmax(220px, 1fr)",
              }
            : {
                gridTemplateColumns: `repeat(${multiCols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${multiRows}, minmax(0, 1fr))`,
              }
          : {
              gridTemplateColumns: t.cols,
              gridTemplateRows: t.rows,
              gridTemplateAreas: t.areas,
            }
      }
    >
      {tabs.map((tab, index) => {
        const pane = vis.indexOf(tab.id);
        const isFocused = tab.id === activeTabId;
        const isIncluded = !tab.excluded;
        const showInMulti = isMultiGrid && (isFocused || pane >= 0 || index < effectiveRevealed);
        const isVisible = isMultiGrid ? showInMulti : pane >= 0;

        const cellStyle: React.CSSProperties = isMultiGrid
          ? showInMulti
            ? { contain: "layout style" }
            : { display: "none" }
          : pane >= 0
            ? { gridArea: `p${pane}`, contain: "layout style" }
            : { display: "none" };

        const cellClass = isMultiGrid
          ? `min-h-0 min-w-0 overflow-hidden rounded-md border ${
              isIncluded
                ? isFocused
                  ? "border-amber-400 ring-1 ring-amber-400/40"
                  : "border-amber-500/50"
                : "border-navy-700 opacity-60"
            }`
          : `min-h-0 min-w-0 overflow-hidden rounded-md border ${
              n > 1 && pane === focusedPane ? "border-cyan-400/50" : "border-navy-700"
            }`;

        return (
          <div key={tab.id} style={cellStyle} className={cellClass}>
            <Pane tab={tab} visible={isVisible} hideStatusBar={compactStatus} />
          </div>
        );
      })}
      {isMultiGrid
        ? null
        : vis.map((id, i) =>
            id ? null : (
              <div
                key={`empty-${i}`}
                style={{ gridArea: `p${i}` }}
                className="flex items-center justify-center rounded-md border border-dashed border-navy-700 text-[12px] text-slate-600"
              >
                Empty pane — open a session or click a tab
              </div>
            ),
          )}
    </div>
  );
}

const Pane = memo(function Pane({
  tab,
  visible,
  hideStatusBar = false,
}: {
  tab: Tab;
  visible: boolean;
  hideStatusBar?: boolean;
}) {
  const session = useApp((s) => s.workspace.sessions.find((x) => x.id === tab.sessionId));
  const multiExec = useApp((s) => s.multiExec);
  const watermark = useApp((s) => s.settings.watermarkEnabled);
  const st = useApp.getState;
  const dot = tab.status === "connected" ? "connected" : tab.status === "error" ? "error" : tab.status === "closed" ? "unknown" : "connecting";

  const toggleLog = async () => {
    if (!tab.connId) return;
    try {
      if (tab.logging) {
        await api.transcriptStop(tab.connId);
        st().updateTab(tab.id, { logging: null });
        st().toast("info", `Transcript saved: ${tab.logging}`);
      } else {
        const { path } = await api.transcriptStart(tab.connId);
        st().updateTab(tab.id, { logging: path });
        st().toast("success", `Logging to ${path} (passwords redacted)`);
      }
    } catch (e) {
      st().toast("error", errorMessage(e));
    }
  };

  const canSftp = session?.protocol === "ssh" && session.sftpEnabled;

  return (
    <div className="flex h-full flex-col bg-navy-900" onMouseDown={() => st().activateTab(tab.id)}>
      <div className="flex h-7 shrink-0 items-center gap-2 border-b border-navy-700 bg-navy-850 px-2 text-[12px]">
        <StatusDot state={dot} title={tab.statusMessage || tab.status} />
        {session && <DeviceIcon type={session.deviceType} size={13} />}
        {(tab.status === "connected" || tab.detectedOs) && (
          <OsIcon os={tab.detectedOs || session?.osProfile || (session?.deviceType === "linux_server" ? "linux" : "generic")} size={13} />
        )}
        <span className="truncate font-medium text-slate-200">{tab.title}</span>
        {session && (
          <span className="truncate font-mono text-[11px] text-slate-500" dir="ltr">
            {session.protocol === "serial"
              ? `serial ${session.host} ${session.serial.baudRate} ${session.serial.dataBits}${session.serial.parity[0].toUpperCase()}${session.serial.stopBits}`
              : `${session.protocol}://${session.username ? `${session.username}@` : ""}${session.host}:${session.port}`}
          </span>
        )}
        <span className="flex-1" />
        {tab.logging && (
          <span className="flex items-center gap-1 rounded bg-red-500/15 px-1.5 text-[10px] font-semibold text-red-300">
            <CircleDot size={10} className="animate-pulse" /> REC
          </span>
        )}
        {multiExec && (
          <button
            className={`icon-btn h-6 w-6 ${tab.excluded ? "text-slate-600" : "icon-btn-active"}`}
            title={tab.excluded ? "Excluded from MultiExec — click to include" : "Receiving MultiExec input — click to exclude"}
            onClick={() => st().toggleExcluded(tab.id)}
          >
            {tab.excluded ? <UserX size={13} /> : <Users size={13} />}
          </button>
        )}
        <button className={`icon-btn h-6 w-6 ${tab.logging ? "icon-btn-active" : ""}`} title="Session transcript (passwords redacted)" disabled={!tab.connId} onClick={toggleLog}>
          <FileText size={13} />
        </button>
        {canSftp && (
          <button
            className={`icon-btn h-6 w-6 ${tab.sftpOpen ? "icon-btn-active" : ""}`}
            title="SFTP browser"
            disabled={tab.status !== "connected"}
            onClick={() => st().updateTab(tab.id, { sftpOpen: !tab.sftpOpen })}
          >
            <FolderTree size={13} />
          </button>
        )}
        {(tab.status === "closed" || tab.status === "error") && (
          <button className="icon-btn h-6 w-6" title="Reconnect (R)" onClick={() => st().reconnectTab(tab.id)}>
            <RotateCw size={13} />
          </button>
        )}
        <button className="icon-btn h-6 w-6 hover:text-red-300" title="Close" onClick={() => st().closeTab(tab.id)}>
          <X size={13} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1">
        <div
          className="relative min-w-0 flex-1 flex flex-col"
          style={{ backgroundColor: "var(--pt-term-bg, rgb(var(--pt-navy-950)))" }}
        >
          {watermark && session && (
            <div className="pointer-events-none absolute inset-0 z-0 flex select-none flex-col items-center justify-center overflow-hidden text-center opacity-[0.06]">
              <div className="text-[clamp(28px,6vw,84px)] font-black tracking-tight text-slate-400">{session.name || session.host}</div>
              <div className="mt-1 font-mono text-[clamp(12px,1.6vw,22px)] text-slate-500">{sessionLabel(session)}</div>
            </div>
          )}
          <div className="relative flex-1 min-h-0">
            <TerminalView tab={tab} visible={visible} />
          </div>
          {tab.status === "connected" && !hideStatusBar && <SessionStatusBar tab={tab} />}
        </div>
        {tab.sftpOpen && tab.connId && <SftpPanel tab={tab} />}
      </div>
    </div>
  );
});
