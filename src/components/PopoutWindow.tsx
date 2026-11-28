import { ArrowLeftToLine, Maximize, Minimize, RotateCw, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../lib/i18n";
import { api } from "../lib/ipc";
import { macrosFor } from "../lib/macros";
import { termRegistry } from "../lib/termRegistry";
import { applyTheme } from "../lib/themes";
import { useApp } from "../store/useApp";
import type { Tab } from "../types";
import { DeviceIcon, StatusDot } from "./DeviceIcon";
import { TerminalView } from "./TerminalView";

export function PopoutWindow({ sessionId }: { sessionId: string }) {
  const t = useT();
  const theme = useApp((s) => s.settings.theme);
  const workspace = useApp((s) => s.workspace);
  const session = useMemo(() => workspace.sessions.find((s) => s.id === sessionId), [workspace, sessionId]);
  const [fullscreen, setFullscreen] = useState(false);
  const tabId = useMemo(() => `popout-${sessionId}`, [sessionId]);

  // Initial tab representation
  const [initialTab] = useState<Tab>(() => ({
    id: tabId,
    sessionId,
    title: session?.name || session?.host || "Terminal",
    connId: null,
    status: "connecting",
    statusMessage: "",
    excluded: false,
    logging: null,
    sftpOpen: false,
    generation: 0,
  }));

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

  const toggleFs = async () => {
    await api.setFullscreen(!fullscreen);
    setFullscreen(await api.isFullscreen());
  };

  const attachBack = async () => {
    try {
      await api.emitEvent("attach-tab", { sessionId });
      await api.closeCurrentWindow();
    } catch {
      window.close();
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
      {/* Header */}
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-navy-700 bg-navy-900 px-3">
        <div className="flex items-center gap-2">
          {session && <DeviceIcon type={session.deviceType} size={15} />}
          <span className="font-semibold text-sm text-slate-100">
            {session?.name || session?.host || "Terminal"}
          </span>
          {session && (
            <span className="font-mono text-xs text-slate-400">
              ({session.protocol}://{session.host}:{session.port})
            </span>
          )}
          <StatusDot state={dotState} />
          <span className="text-[11px] text-slate-400">
            {tab.statusMessage || tab.status}
          </span>
        </div>

        {/* Snippets / Macros */}
        {macros.length > 0 && (
          <div className="ml-4 flex items-center gap-1 overflow-x-auto py-1">
            {macros.map((m) => (
              <button
                key={m.id}
                className="chip text-[11px] hover:text-cyan-300"
                onClick={() => sendCommand(m.command)}
                title={m.command}
              >
                {m.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1" />

        {/* Actions */}
        {(tab.status === "closed" || tab.status === "error") && (
          <button
            className="btn py-1 px-2 text-xs"
            onClick={reconnect}
            title="Reconnect (R)"
          >
            <RotateCw size={13} /> {t("reconnect")}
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

        <button className="icon-btn h-7 w-7" onClick={toggleFs} title="Fullscreen (F11)">
          {fullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
        </button>

        <button className="icon-btn h-7 w-7 hover:text-red-400" onClick={() => void api.closeCurrentWindow()} title="Close window">
          <X size={15} />
        </button>
      </header>

      {/* Terminal View full pane */}
      <main className="relative flex-1 min-h-0 bg-navy-950">
        <TerminalView tab={tab} visible={true} />
      </main>
    </div>
  );
}
