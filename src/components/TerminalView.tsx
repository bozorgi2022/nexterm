import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal } from "@xterm/xterm";
import { useEffect, useRef, useState } from "react";
import { ExitDetector, shouldAutoClose } from "../lib/exitDetect";
import { createHighlighter } from "../lib/highlight";
import { api, errorMessage } from "../lib/ipc";
import { termRegistry } from "../lib/termRegistry";
import { getTerminalTheme } from "../lib/themes";
import { useApp } from "../store/useApp";
import type { Tab, TermEvent } from "../types";

/**
 * One xterm.js instance bound to one backend connection. The component stays
 * mounted while its tab exists (hidden when not in a pane) so scrollback survives
 * layout changes.
 */
export function TerminalView({ tab, visible }: { tab: Tab; visible: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const connRef = useRef<string | null>(null);
  const fontSize = useApp((s) => s.settings.fontSize);
  const theme = useApp((s) => s.settings.theme);

  // If tab is visible on initial mount, initialize immediately (0ms).
  // If tab is in background (when 20 tabs open at once), defer mounting slightly
  // so the active terminal has full main-thread priority and zero lag.
  const [ready, setReady] = useState(visible);

  useEffect(() => {
    if (visible && !ready) {
      setReady(true);
    } else if (!ready) {
      const t = setTimeout(() => setReady(true), 35);
      return () => clearTimeout(t);
    }
  }, [visible, ready]);

  // Update theme dynamically whenever user switches theme
  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = getTerminalTheme(theme);
    }
  }, [theme]);

  // Create the terminal once.
  useEffect(() => {
    if (!ready) return;
    const term = new Terminal({
      fontFamily: '"JetBrains Mono", "Cascadia Mono", Consolas, monospace',
      fontSize: useApp.getState().settings.fontSize,
      lineHeight: 1.15,
      cursorBlink: true,
      allowTransparency: false,
      scrollback: 10000,
      theme: getTerminalTheme(useApp.getState().settings.theme),
      rightClickSelectsWord: true,
      macOptionIsMeta: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.loadAddon(new SearchAddon());
    term.open(host.current!);
    termRef.current = term;
    fitRef.current = fit;

    // Copy on Ctrl+Shift+C, paste on Ctrl+Shift+V (Ctrl+C stays SIGINT), Ctrl+Tab / Ctrl+Shift+Tab navigation
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      if (e.ctrlKey && (e.code === "Tab" || e.key === "Tab")) {
        // Prevent xterm from sending Tab (\t) to SSH session.
        // The global window keydown listener in Toolbar handles tab switching once.
        return false;
      }
      if (e.ctrlKey && e.shiftKey && e.code === "KeyC") {
        const sel = term.getSelection();
        if (sel) void navigator.clipboard.writeText(sel);
        return false;
      }
      if (e.ctrlKey && e.shiftKey && e.code === "KeyV") {
        void navigator.clipboard.readText().then((t) => t && useApp.getState().sendToTerminals(t, tab.id));
        return false;
      }
      return true;
    });

    const detector = new ExitDetector();
    termRegistry.set(tab.id, {
      focus: () => term.focus(),
      fit: () => {
        try {
          if (host.current && host.current.offsetWidth > 0) fit.fit();
        } catch {
          /* not attached yet */
        }
      },
      paste: (t) => term.paste(t),
      clear: () => term.clear(),
      detector,
    });

    const onData = term.onData((data) => {
      const st = useApp.getState();
      const me = st.tabs.find((t) => t.id === tab.id);
      if (me && (me.status === "closed" || me.status === "error") && !connRef.current && (data === "r" || data === "R")) {
        st.reconnectTab(tab.id);
        return;
      }
      // A disconnected pane still relays MultiExec input to the others.
      st.sendToTerminals(data, tab.id);
    });
    const onResize = term.onResize(({ cols, rows }) => {
      if (connRef.current) void api.terminalResize(connRef.current, cols, rows).catch(() => {});
    });
    const ro = new ResizeObserver(() => termRegistry.get(tab.id)?.fit());
    ro.observe(host.current!);

    return () => {
      ro.disconnect();
      onData.dispose();
      onResize.dispose();
      termRegistry.delete(tab.id);
      term.dispose();
    };
  }, [tab.id, ready]);

  // (Re)connect whenever the tab's generation changes or when ready.
  useEffect(() => {
    if (!ready || !termRef.current) return;
    const term = termRef.current;
    const hl = createHighlighter();
    let disposed = false;
    const st = useApp.getState;
    try {
      fitRef.current?.fit();
    } catch {
      /* hidden */
    }
    if (tab.generation > 0) term.write(`\r\n\x1b[2m── reconnecting ──\x1b[0m\r\n`);
    const detector = termRegistry.get(tab.id)!.detector;

    const onEvent = (ev: TermEvent) => {
      if (disposed) return;
      switch (ev.type) {
        case "data":
          term.write(st().settings.highlightEnabled ? hl.process(ev.data, st().settings.syntaxColors) : ev.data);
          break;
        case "status":
          st().setTabStatus(tab.id, ev.state, ev.message);
          if (ev.state === "connecting" || ev.state === "authenticating") term.write(`\x1b[2m${ev.message}\x1b[0m\r\n`);
          if (ev.state === "connected") {
            term.focus();
            st().markConnected(tab.sessionId);
          }
          break;
        case "closed": {
          connRef.current = null;
          st().updateTab(tab.id, { connId: null, logging: null });
          if (shouldAutoClose(ev.clean, detector, st().settings.autoCloseOnExit)) {
            st().closeTab(tab.id);
            return;
          }
          st().setTabStatus(tab.id, ev.clean ? "closed" : "error", ev.reason);
          term.write(`\r\n\x1b[${ev.clean ? "33" : "31"}m■ ${ev.clean ? "Session closed" : "Disconnected"}: ${ev.reason}\x1b[0m\r\n\x1b[2mPress R to reconnect.\x1b[0m\r\n`);
          break;
        }
      }
    };

    const starter = tab.connId
      ? api.terminalAttach(tab.connId, term.cols, term.rows, onEvent)
      : api.terminalOpen(tab.sessionId, term.cols, term.rows, onEvent);

    starter
      .then((connId) => {
        if (disposed) {
          return;
        }
        connRef.current = connId;
        st().updateTab(tab.id, { connId, status: "connected" });
      })
      .catch((e) => {
        if (disposed) return;
        st().setTabStatus(tab.id, "error", errorMessage(e));
        term.write(`\r\n\x1b[31mConnection failed: ${errorMessage(e)}\x1b[0m\r\n\x1b[2mPress R to retry.\x1b[0m\r\n`);
      });

    return () => {
      disposed = true;
      connRef.current = null;
    };
  }, [ready, tab.id, tab.generation, tab.sessionId]);

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.fontSize = fontSize;
      termRegistry.get(tab.id)?.fit();
    }
  }, [fontSize, tab.id]);

  useEffect(() => {
    if (visible) {
      const t = setTimeout(() => termRegistry.get(tab.id)?.fit(), 30);
      return () => clearTimeout(t);
    }
  }, [visible, tab.id]);

  return <div ref={host} className="relative z-10 h-full w-full" onMouseDown={() => useApp.getState().activateTab(tab.id)} />;
}
