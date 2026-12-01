import { ArrowLeftToLine, Copy, GripVertical, Maximize, Minimize, Minus, RotateCw, Square, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { macrosFor } from "../lib/macros";
import { termRegistry } from "../lib/termRegistry";
import { applyTheme } from "../lib/themes";
import { useApp } from "../store/useApp";
import type { Tab } from "../types";
import { DeviceIcon, StatusDot } from "./DeviceIcon";
import { OsIcon } from "./OsIcon";
import { SessionStatusBar } from "./SessionStatusBar";
import { TerminalView } from "./TerminalView";

export function PopoutWindow({ sessionId }: { sessionId: string }) {
  const t = useT();
  const theme = useApp((s) => s.settings.theme);
  const workspace = useApp((s) => s.workspace);
  const session = useMemo(() => workspace.sessions.find((s) => s.id === sessionId), [workspace, sessionId]);
  const [fullscreen, setFullscreen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const tabId = useMemo(() => `popout-${sessionId}`, [sessionId]);

  // Initial tab representation — check if existing live connection was passed
  const [initialTab] = useState<Tab>(() => {
    const win = typeof window !== "undefined" ? (window as any) : {};
    const initConnId = win.__POPOUT_CONN_ID__ || new URLSearchParams(window.location.search).get("connId") || null;
    return {
      id: tabId,
      sessionId,
      title: session?.name || session?.host || "Terminal",
      connId: initConnId,
      status: initConnId ? "connected" : "connecting",
      statusMessage: initConnId ? "attached" : "",
      excluded: false,
      logging: null,
      sftpOpen: false,
      generation: 0,
    };
  });

  // Keep tab in Zustand store so TerminalView can update status & tabs smoothly
  useEffect(() => {
    const cur = useApp.getState().tabs;
    if (!cur.some((t) => t.id === tabId)) {
      useApp.setState((s) => ({
        tabs: [...s.tabs, initialTab],
        activeTabId: tabId,
      }));
    }
  }, [tabId, initialTab]);

  // Live tab from state (tracks live status, connId, errors)
  const tab = useApp((s) => s.tabs.find((t) => t.id === tabId)) || initialTab;

  // Apply theme
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Ensure vault & workspace are loaded in this window
  useEffect(() => {
    void useApp.getState().refreshVault().catch(() => {});
  }, []);

  // Update tab title once session is loaded
  useEffect(() => {
    if (session) {
      useApp.getState().updateTab(tabId, {
        title: session.name || session.host,
      });
    }
  }, [session, tabId]);

  // Listen for re-attach signals from main window and check OS-level window moves
  useEffect(() => {
    const un = api.on<{ sessionId: string }>("close-popout", (d) => {
      if (d?.sessionId === sessionId) {
        void api.closeCurrentWindow();
      }
    });

    let timer: any = null;
    let unMove: any = null;
    import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => {
        try {
          const w = getCurrentWindow();
          unMove = w.onMoved(async () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(async () => {
              try {
                const isDocked = await api.checkTabBarDock(w.label);
                if (isDocked) {
                  const latestConnId = useApp.getState().tabs.find((t) => t.id === tabId)?.connId ?? tab.connId;
                  await api.emitEvent("attach-tab", { sessionId, connId: latestConnId });
                  await api.closeCurrentWindow();
                }
              } catch {
                /* ignore */
              }
            }, 300);
          });
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});

    return () => {
      un.then((fn) => fn());
      if (unMove) unMove.then((fn: any) => fn());
      if (timer) clearTimeout(timer);
    };
  }, [sessionId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.code === "KeyW" || e.key === "w" || e.key === "W") && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        void api.closeCurrentWindow();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const toggleFs = async () => {
    await api.setFullscreen(!fullscreen);
    setFullscreen(await api.isFullscreen());
  };

  const handleToggleMaximize = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const label = getCurrentWindow().label;
      const max = await api.toggleMaximizeWindow(label);
      setIsMaximized(max);
    } catch {
      setIsMaximized(!isMaximized);
    }
  };

  const handleMinimize = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const label = getCurrentWindow().label;
      await api.minimizeWindow(label);
    } catch {}
  };

  const attachBack = async () => {
    try {
      await api.emitEvent("attach-tab", { sessionId, connId: tab.connId });
      await api.closeCurrentWindow();
    } catch (err) {
      console.error("attachBack error:", err);
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        await getCurrentWindow().destroy();
      } catch {
        window.close();
      }
    }
  };

  const reconnect = () => {
    useApp.getState().reconnectTab(tabId);
  };

  const macros = useMemo(() => macrosFor(workspace.macros, session?.osProfile ?? null), [workspace.macros, session]);

  const sendCommand = (cmd: string) => {
    termRegistry.get(tab.id)?.paste(`${cmd}\r`);
  };

  const dotState = tab.status === "connected" ? "connected" : tab.status === "error" ? "error" : tab.status === "closed" ? "unknown" : "connecting";

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-navy-950 font-sans text-slate-200 select-none" dir="ltr">
      {/* Header — Custom Title Bar with Full-Width Native Window Dragging */}
      <header
        data-tauri-drag-region
        onMouseDown={(e) => {
          if (e.button !== 0 || e.detail !== 1) return;
          const target = e.target as HTMLElement;
          if (target.closest("button, a, input, select, textarea, [data-no-drag]")) return;
          if (!target.hasAttribute("data-tauri-drag-region")) {
            void import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
              getCurrentWindow().startDragging().catch(() => {})
            );
          }
        }}
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement;
          if (!target.closest("button, a, input, select, textarea, [data-no-drag]")) {
            void handleToggleMaximize();
          }
        }}
        className="flex h-10 shrink-0 items-center border-b border-navy-700/80 bg-navy-900 pl-3 pr-0 select-none text-slate-300"
      >
        <div
          data-tauri-drag-region
          className="flex items-center gap-2 cursor-grab active:cursor-grabbing min-w-0 max-w-[60%] h-full pr-3"
          title="برای جابه‌جایی پنجره بکشید (برای بازگشت به پنجره اصلی روی نوار تب‌ها رها کنید)"
        >
          <GripVertical size={14} className="text-slate-400 shrink-0 pointer-events-none" />
          <span className="shrink-0 pointer-events-none">
            {session && <DeviceIcon type={session.deviceType} size={15} />}
          </span>
          <span className="shrink-0 pointer-events-none">
            <OsIcon os={tab.detectedOs || session?.osProfile || (session?.deviceType === "linux_server" ? "linux" : "generic")} size={15} />
          </span>
          <span className="font-semibold text-sm text-slate-100 truncate pointer-events-none">
            {session?.name || session?.host || "Terminal"}
          </span>
          {session && (
            <span className="font-mono text-xs text-slate-400 shrink-0 hidden sm:inline pointer-events-none">
              ({session.protocol}://{session.host}:{session.port})
            </span>
          )}
          <span className="shrink-0 pointer-events-none">
            <StatusDot state={dotState} />
          </span>
          <span className="text-[11px] text-slate-400 truncate hidden md:inline pointer-events-none">
            {tab.statusMessage || tab.status}
          </span>
        </div>

        {/* Generous Empty Window Drag Handle */}
        <div
          data-tauri-drag-region
          className="flex-1 h-full min-w-12 cursor-grab active:cursor-grabbing"
          title="برای جابه‌جایی پنجره بکشید"
        />

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {(tab.status === "closed" || tab.status === "error") && (
            <button
              className="btn py-1 px-2 text-xs"
              onClick={reconnect}
              title="Reconnect (R)"
            >
              <RotateCw size={12} /> {t("reconnect")}
            </button>
          )}

          <button
            className="btn-primary py-1 px-2.5 text-xs font-fa flex items-center gap-1.5"
            onClick={attachBack}
            title="بازگشت به پنجره اصلی و تب‌ها"
          >
            <ArrowLeftToLine size={13} />
            <span>{t("attachToMain") || "بازگشت به پنجره اصلی"}</span>
          </button>

          <button className="icon-btn" onClick={toggleFs} title="Fullscreen (F11)">
            {fullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
          </button>
        </div>

        {/* Separator before window controls */}
        <div className="mx-1 h-4 w-px bg-navy-700/80" />

        {/* Native-style Title Bar Window Controls */}
        <div className="flex h-full items-center">
          <button
            type="button"
            onClick={handleMinimize}
            className="flex h-full items-center justify-center px-3 text-slate-400 hover:bg-navy-800 hover:text-slate-100 active:bg-navy-700 transition-colors"
            title="Minimize"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            onClick={handleToggleMaximize}
            className="flex h-full items-center justify-center px-3 text-slate-400 hover:bg-navy-800 hover:text-slate-100 active:bg-navy-700 transition-colors"
            title={isMaximized ? "Restore" : "Maximize"}
          >
            {isMaximized ? <Copy size={11} className="rotate-90" /> : <Square size={11} />}
          </button>
          <button
            type="button"
            onClick={() => void api.closeCurrentWindow()}
            className="flex h-full items-center justify-center px-3.5 text-slate-400 hover:bg-red-600 hover:text-white active:bg-red-700 transition-colors"
            title="Close"
          >
            <X size={14} />
          </button>
        </div>
      </header>

      {/* Dedicated Snippets / Macros Bar (kept out of the title bar so window dragging always has plenty of space) */}
      {macros.length > 0 && (
        <div className="flex h-8 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-navy-800/80 bg-navy-900/75 px-3">
          {macros.map((m) => (
            <button
              key={m.id}
              className="chip shrink-0 text-[11px] hover:text-cyan-300"
              onClick={() => sendCommand(m.command)}
              title={m.command}
            >
              {m.name}
            </button>
          ))}
        </div>
      )}

      {/* Terminal View full pane */}
      <main
        className="relative flex-1 min-h-0 flex flex-col"
        style={{ backgroundColor: "var(--pt-term-bg, rgb(var(--pt-navy-950)))" }}
      >
        <div className="relative flex-1 min-h-0">
          <TerminalView tab={tab} visible={true} />
        </div>
        {tab.status === "connected" && <SessionStatusBar tab={tab} />}
      </main>
    </div>
  );
}
