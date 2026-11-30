import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal } from "@xterm/xterm";
import { useEffect, useRef, useState } from "react";
import { ExitDetector, shouldAutoClose } from "../lib/exitDetect";
import { createHighlighter } from "../lib/highlight";
import { api, errorMessage } from "../lib/ipc";
import { stripAnsi, telemetry } from "../lib/telemetry";
import { termRegistry } from "../lib/termRegistry";
import { getTerminalTheme } from "../lib/themes";
import { TERMINAL_FONTS } from "../lib/fonts";
import { useApp } from "../store/useApp";
import type { Tab, TermEvent } from "../types";
import type { DetectedOs } from "./OsIcon";

function detectOsFromStream(rawData: string, currentOs?: string | null): DetectedOs | null {
  const data = stripAnsi(rawData);
  const isCisco = currentOs === "cisco_ios" || currentOs === "cisco_nxos";

  // 1. Cisco IOS / Catalyst / IOS-XE
  if (
    /cisco\s+ios|cisco\s+internetwork|catalyst|cisco.*software|ios-xe|ios\s*\(tm\)|ws-c\d+|c9[235]00|c1000|c2960|c3560|c3750|c3850|%[a-z0-9_]+-[0-7]-[a-z0-9_]+:/i.test(data) ||
    /cisco systems|technical support: http:\/\/www\.cisco\.com/i.test(data) ||
    /line protocol on interface.*changed state/i.test(data) ||
    /(?:switch|router|c2960|cat9k|cisco)[#>](\s*)$/im.test(data)
  ) {
    return "cisco_ios";
  }

  // 2. Cisco NX-OS / Nexus
  if (/nexus|cisco nexus|nx-os|cisco.*nx-os|n9k|n7k|n5k/i.test(data)) {
    return "cisco_nxos";
  }

  // 3. MikroTik RouterOS - requires explicit MikroTik / RouterOS signature, never loose [admin@
  if (
    /mikrotik|routeros/i.test(data) ||
    /\[[a-zA-Z0-9_.-]+@[a-zA-Z0-9_.-]+\]\s+>/i.test(data)
  ) {
    if (!isCisco) {
      return "mikrotik";
    }
  }

  // 4. Linux Server / Distros
  if (/ubuntu|debian|centos|red hat|rhel|almalinux|rocky linux|arch linux|alpine|gnu\/linux|linux \d\.\d|root@|deploy@|~#|~\$/i.test(data)) {
    if (!isCisco) {
      return "linux";
    }
  }

  // 5. KT-NOS Industrial Switches
  if (/kt-nos|sae industrial/i.test(data)) {
    return "kt_nos";
  }

  // 6. Microsoft Windows
  if (/microsoft windows|powershell|c:\\>/i.test(data)) {
    return "windows";
  }

  // 7. General network switch prompt: e.g. "Bozorgi-Ejlas# " or "Switch(config)#"
  if (/[\r\n][A-Za-z0-9_.-]+(?:\([-\w]+\))?[#>](\s*)$/m.test(data) && !data.includes("@") && !data.includes("$")) {
    if (isCisco || /cisco|switch|catalyst|core|access|router/i.test(data)) {
      return "cisco_ios";
    }
  }

  return null;
}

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
  const terminalFont = useApp((s) => s.settings.terminalFont);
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
    const initialFontId = useApp.getState().settings.terminalFont || "JetBrains Mono";
    const initialMatch = TERMINAL_FONTS.find((f) => f.id === initialFontId) || TERMINAL_FONTS[0];

    const term = new Terminal({
      fontFamily: initialMatch.fontFamily,
      fontSize: useApp.getState().settings.fontSize || 14,
      lineHeight: 1.15,
      cursorBlink: true,
      allowTransparency: false,
      scrollback: 10000,
      theme: getTerminalTheme(useApp.getState().settings.theme),
      rightClickSelectsWord: true,
      macOptionIsMeta: true,
      cols: 120,
      rows: 35,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.loadAddon(new SearchAddon());
    term.open(host.current!);
    termRef.current = term;
    fitRef.current = fit;

    // Copy on Ctrl+Shift+C, paste on Ctrl+Shift+V (Ctrl+C stays SIGINT), Ctrl+Tab / Ctrl+Shift+Tab navigation, Ctrl+W close tab
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      if (e.ctrlKey && (e.code === "Tab" || e.key === "Tab")) {
        // Prevent xterm from sending Tab (\t) to SSH session.
        // The global window keydown listener in Toolbar handles tab switching once.
        return false;
      }
      if ((e.ctrlKey || e.metaKey) && (e.code === "KeyW" || e.key === "w" || e.key === "W") && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        if (tab.id.startsWith("popout-")) {
          void api.closeCurrentWindow();
        } else {
          useApp.getState().closeTab(tab.id);
        }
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
          if (host.current && host.current.offsetWidth > 100 && host.current.offsetHeight > 100) {
            fit.fit();
            if (term.cols >= 40 && term.rows >= 10) {
              termRegistry.setDimensions(term.cols, term.rows);
            }
          }
        } catch {
          /* not attached yet */
        }
      },
      paste: (t) => term.paste(t),
      clear: () => term.clear(),
      updateTypography: (family: string, size?: number) => {
        try {
          if (family) term.options.fontFamily = family;
          if (size) term.options.fontSize = size;
          // Invalidate render cache and force full redraw
          const core = (term as unknown as { _core?: { _renderService?: { clear(): void } } })._core;
          core?._renderService?.clear();
          (term as unknown as { clearTextureAtlas?(): void }).clearTextureAtlas?.();
          term.refresh(0, term.rows - 1);
          fit.fit();
        } catch {
          /* ignore */
        }
      },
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
      if (host.current && host.current.offsetWidth > 100 && host.current.offsetHeight > 100) {
        fitRef.current?.fit();
      }
    } catch {
      /* hidden */
    }
    if (tab.generation > 0) term.write(`\r\n\x1b[2m── reconnecting ──\x1b[0m\r\n`);
    const detector = termRegistry.get(tab.id)!.detector;

    const onEvent = (ev: TermEvent) => {
      if (disposed) return;
      switch (ev.type) {
        case "data": {
          telemetry.recordRx(tab.id, ev.data.length);
          telemetry.feedStream(tab.id, ev.data);
          const liveTab = st().tabs.find((x) => x.id === tab.id);
          const sess = st().workspace.sessions.find((x) => x.id === tab.sessionId);
          const currentOs = liveTab?.detectedOs || st().detectedOs?.[tab.sessionId] || sess?.osProfile;
          const detected = detectOsFromStream(ev.data, currentOs);
          if (detected) {
            st().setDetectedOs(tab.sessionId, detected);
            if (liveTab?.detectedOs !== detected) {
              st().updateTab(tab.id, { detectedOs: detected });
            }
          }
          term.write(st().settings.highlightEnabled ? hl.process(ev.data, st().settings.syntaxColors) : ev.data);
          break;
        }
        case "telemetry": {
          telemetry.feedStream(tab.id, ev.data);
          const liveTab = st().tabs.find((x) => x.id === tab.id);
          const sess = st().workspace.sessions.find((x) => x.id === tab.sessionId);
          const currentOs = liveTab?.detectedOs || st().detectedOs?.[tab.sessionId] || sess?.osProfile;
          const detected = detectOsFromStream(ev.data, currentOs);
          if (detected) {
            st().setDetectedOs(tab.sessionId, detected);
            if (liveTab?.detectedOs !== detected) {
              st().updateTab(tab.id, { detectedOs: detected });
            }
          }
          break;
        }
        case "status": {
          st().setTabStatus(tab.id, ev.state, ev.message);
          if (ev.state === "connecting" || ev.state === "authenticating") term.write(`\x1b[2m${ev.message}\x1b[0m\r\n`);
          if (ev.state === "connected") {
            term.focus();
            st().markConnected(tab.sessionId);
            const sess = st().workspace.sessions.find((x) => x.id === tab.sessionId);
            const initialOs: DetectedOs = sess?.osProfile ?? (
              sess?.deviceType === "linux_server" ? "linux" :
              sess?.deviceType === "core" || sess?.deviceType === "distribution" || sess?.deviceType === "access" ? "cisco_ios" :
              sess?.deviceType === "industrial" ? "kt_nos" :
              sess?.deviceType === "mikrotik" ? "mikrotik" :
              "generic"
            );
            st().setDetectedOs(tab.sessionId, initialOs);
            st().updateTab(tab.id, { detectedOs: initialOs });
          }
          break;
        }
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

    // Sane initial dimensions - never open with 1 row or 2 cols
    let initialCols = term.cols;
    let initialRows = term.rows;
    if (initialCols < 40 || initialRows < 10) {
      const fallback = termRegistry.getDimensions();
      initialCols = Math.max(initialCols, fallback.cols);
      initialRows = Math.max(initialRows, fallback.rows);
      term.resize(initialCols, initialRows);
    }

    const starter = tab.connId
      ? api.terminalAttach(tab.connId, initialCols, initialRows, onEvent)
      : api.terminalOpen(tab.sessionId, initialCols, initialRows, onEvent, tab.customUsername || undefined);

    starter
      .then((connId) => {
        if (disposed) {
          return;
        }
        connRef.current = connId;
        const sess = st().workspace.sessions.find((x) => x.id === tab.sessionId);
        const initialOs: DetectedOs = sess?.osProfile ?? (
          sess?.deviceType === "linux_server" ? "linux" :
          sess?.deviceType === "core" || sess?.deviceType === "distribution" || sess?.deviceType === "access" ? "cisco_ios" :
          sess?.deviceType === "industrial" ? "kt_nos" :
          sess?.deviceType === "mikrotik" ? "mikrotik" :
          "generic"
        );
        st().setDetectedOs(tab.sessionId, initialOs);
        st().updateTab(tab.id, { connId, status: "connected", detectedOs: initialOs });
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
      const match = TERMINAL_FONTS.find((f) => f.id === terminalFont) || TERMINAL_FONTS[0];
      termRef.current.options.fontSize = fontSize;
      termRef.current.options.fontFamily = match.fontFamily;
      try {
        const core = (termRef.current as unknown as { _core?: { _renderService?: { clear(): void } } })._core;
        core?._renderService?.clear();
        (termRef.current as unknown as { clearTextureAtlas?(): void }).clearTextureAtlas?.();
        termRef.current.refresh(0, termRef.current.rows - 1);
      } catch {
        /* ignore */
      }
      termRegistry.get(tab.id)?.fit();
    }
  }, [fontSize, terminalFont, tab.id]);

  useEffect(() => {
    if (!visible || !termRef.current) return;
    const term = termRef.current;

    const doFitAndSync = () => {
      try {
        if (host.current && host.current.offsetWidth > 100 && host.current.offsetHeight > 100) {
          fitRef.current?.fit();
          if (term.cols >= 40 && term.rows >= 10) {
            termRegistry.setDimensions(term.cols, term.rows);
          }
          if (connRef.current) {
            void api.terminalResize(connRef.current, term.cols, term.rows).catch(() => {});
          }
        }
      } catch {}
    };

    doFitAndSync();
    const r1 = requestAnimationFrame(doFitAndSync);
    const t1 = setTimeout(doFitAndSync, 50);
    const t2 = setTimeout(doFitAndSync, 200);

    return () => {
      cancelAnimationFrame(r1);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [visible, tab.id]);

  return <div ref={host} className="relative z-10 h-full w-full" onMouseDown={() => useApp.getState().activateTab(tab.id)} />;
}
