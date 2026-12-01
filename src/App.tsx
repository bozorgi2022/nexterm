import { useEffect, useRef, useState } from "react";
import { CommandBar } from "./components/CommandBar";
import { CredentialManager } from "./components/dialogs/CredentialManager";
import { ImportExportDialog } from "./components/dialogs/ImportExportDialog";
import { KnownHostsDialog } from "./components/dialogs/KnownHostsDialog";
import { MacroEditor } from "./components/dialogs/MacroEditor";
import { PromptHost } from "./components/dialogs/PromptDialogs";
import { SettingsDialog } from "./components/dialogs/SettingsDialog";
import { AboutDialog } from "./components/dialogs/AboutDialog";
import { VaultGate } from "./components/dialogs/VaultGate";
import { HomeScreen } from "./components/HomeScreen";
import { FolderEditor, SessionEditor } from "./components/sidebar/SessionEditor";
import { BatchSessionEditor } from "./components/sidebar/BatchSessionEditor";
import { Sidebar } from "./components/sidebar/Sidebar";
import { TabBar } from "./components/TabBar";
import { TerminalGrid } from "./components/TerminalGrid";
import { Toasts } from "./components/Toasts";
import { Toolbar } from "./components/Toolbar";
import { UpdateNotifier } from "./components/UpdateNotifier";
import { api, errorMessage } from "./lib/ipc";
import { applyTheme } from "./lib/themes";
import { applyTypography } from "./lib/fonts";
import { useApp } from "./store/useApp";
import type { AuthPrompt, BackupSummary, HostKeyPrompt, SftpProgress } from "./types";
import { BulkRunDialog } from "./components/dialogs/BulkRunDialog";
import { ConfigBackupsDialog } from "./components/dialogs/ConfigBackupsDialog";
import { SyntaxColorDialog } from "./components/dialogs/SyntaxColorDialog";
import { GuardDialog } from "./components/dialogs/GuardDialog";
import { PopoutWindow } from "./components/PopoutWindow";
import { MobaShell } from "./components/layouts/MobaShell";
import { TermiusShell } from "./components/layouts/TermiusShell";
import { SecureCrtShell } from "./components/layouts/SecureCrtShell";
import { BentoArcShell } from "./components/layouts/BentoArcShell";
import { NocDeckShell } from "./components/layouts/NocDeckShell";

export default function App() {
  const [popoutInfo, setPopoutInfo] = useState<{ isPopout: boolean; sessionId: string }>(() => {
    if (typeof window === "undefined") return { isPopout: false, sessionId: "" };
    const win = window as any;
    const isPop =
      Boolean(win.__IS_POPOUT__) ||
      new URLSearchParams(window.location.search).get("popout") === "true" ||
      window.location.hash.includes("popout");
    const sId =
      win.__POPOUT_SESSION_ID__ ||
      new URLSearchParams(window.location.search).get("sessionId") ||
      (window.location.hash.split("=")[1] ?? "");
    return { isPopout: isPop, sessionId: sId };
  });

  useEffect(() => {
    if (!popoutInfo.isPopout) {
      import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) => {
          try {
            const w = getCurrentWindow();
            if (w.label.startsWith("popout-")) {
              const win = window as any;
              const extracted = win.__POPOUT_SESSION_ID__ || w.label.replace(/^popout-/, "");
              setPopoutInfo({ isPopout: true, sessionId: extracted });
            }
          } catch {
            /* not running in multi-window tauri */
          }
        })
        .catch(() => {});
    }
  }, [popoutInfo.isPopout]);

  if (popoutInfo.isPopout && popoutInfo.sessionId) {
    return <PopoutWindow sessionId={popoutInfo.sessionId} />;
  }

  const vault = useApp((s) => s.vault);
  const tabs = useApp((s) => s.tabs);
  const dialogs = useApp((s) => s.dialogs);
  const sessions = useApp((s) => s.workspace.sessions);
  const settings = useApp((s) => s.settings);
  const probeSecs = useApp((s) => s.settings.probeIntervalSecs);
  const theme = useApp((s) => s.settings.theme);
  const uiLayout = useApp((s) => s.settings.uiLayout ?? "nexterm");
  const [sidebarW, setSidebarW] = useState(() => Number(localStorageGet("pt.sidebarW")) || 340);
  const dragging = useRef(false);
  const st = useApp.getState;

  // Sync theme and UI layout attribute
  useEffect(() => {
    applyTheme(theme, uiLayout);
  }, [theme, uiLayout]);

  // Global hotkeys active across all 6 UI layouts
  useEffect(() => {
    let lastTabSwitch = 0;
    let lastTabClose = 0;
    const h = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        void api.isFullscreen().then((fs) => api.setFullscreen(!fs));
      }
      if (e.ctrlKey && e.shiftKey && e.code === "KeyM") {
        e.preventDefault();
        st().setMultiExec(!st().multiExec);
      }
      if (e.ctrlKey && (e.code === "Tab" || e.key === "Tab")) {
        e.preventDefault();
        const now = Date.now();
        if (now - lastTabSwitch < 120) return;
        lastTabSwitch = now;
        if (e.shiftKey) st().prevTab();
        else st().nextTab();
      }
      if ((e.ctrlKey || e.metaKey) && (e.code === "KeyW" || e.key === "w" || e.key === "W") && !e.shiftKey && !e.altKey) {
        const hasOpenDialog = Object.values(st().dialogs).some(Boolean) || st().prompts.length > 0;
        if (!hasOpenDialog) {
          e.preventDefault();
          const now = Date.now();
          if (now - lastTabClose < 150) return;
          lastTabClose = now;
          const activeTabId = st().activeTabId;
          if (activeTabId) st().closeTab(activeTabId);
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Sync typography
  useEffect(() => {
    applyTypography(settings);
  }, [settings.fontFa, settings.fontSizeFa, settings.fontEn, settings.fontSizeEn, settings.language]);

  // Boot + backend events.
  useEffect(() => {
    st().refreshVault().catch((e) => st().toast("error", errorMessage(e)));
    const subs = [
      api.on<Omit<HostKeyPrompt, "kind">>("hostkey-prompt", (p) => st().pushPrompt({ ...p, kind: "hostkey" })),
      api.on<Omit<AuthPrompt, "kind">>("auth-prompt", (p) => st().pushPrompt({ ...p, kind: "auth" })),
      api.on("vault-locked", () => {
        useApp.setState((s) => ({
          vault: s.vault ? { ...s.vault, unlocked: false } : s.vault,
          credentials: [],
          workspace: { version: 1, folders: [], sessions: [], macros: [] },
          online: {},
        }));
      }),
      api.on<SftpProgress>("sftp-progress", (p) => st().setTransfer(p)),
      api.on<BackupSummary>("config-backup-finished", (s) =>
        st().toast(s.failed ? "error" : "info", `Scheduled config backup: ${s.changed} changed, ${s.unchanged} unchanged, ${s.failed} failed`),
      ),
      api.on<{ sessionId: string; connId?: string }>("attach-tab", (d) => {
        if (d?.sessionId) {
          st().openSessions([d.sessionId], d.connId);
        }
      }),
    ];
    return () => subs.forEach((p) => p.then((un) => un()));
  }, []);

  // Report user activity (throttled) for the auto-lock timer.
  useEffect(() => {
    let last = 0;
    const touch = () => {
      const now = Date.now();
      if (now - last > 30_000) {
        last = now;
        void api.touchActivity().catch(() => {});
      }
    };
    window.addEventListener("keydown", touch, true);
    window.addEventListener("mousedown", touch, true);
    return () => {
      window.removeEventListener("keydown", touch, true);
      window.removeEventListener("mousedown", touch, true);
    };
  }, []);

  // Online/offline probing for the sidebar status filter.
  useEffect(() => {
    if (!vault?.unlocked || !probeSecs || !sessions.length) return;
    let cancelled = false;
    const run = () =>
      api
        .probeHosts(sessions.filter((s) => !s.jumpHostId && s.protocol !== "serial").map((s) => ({ id: s.id, host: s.host, port: s.port })))
        .then((m) => !cancelled && st().setOnline(m))
        .catch(() => {});
    void run();
    const t = setInterval(run, Math.max(10, probeSecs) * 1000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [vault?.unlocked, probeSecs, sessions]);

  // Sidebar resize.
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (!dragging.current) return;
      setSidebarW(Math.min(640, Math.max(240, e.clientX)));
    };
    const up = () => {
      if (dragging.current) {
        dragging.current = false;
        document.body.style.cursor = "";
        localStorageSet("pt.sidebarW", String(sidebarW));
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [sidebarW]);

  if (!vault) {
    return <div className="flex h-full items-center justify-center text-slate-500">Starting NexTerm…</div>;
  }

  const startResize = () => {
    dragging.current = true;
    document.body.style.cursor = "col-resize";
  };

  const renderShell = () => {
    switch (uiLayout) {
      case "mobaxterm":
        return <MobaShell sidebarW={sidebarW} startResize={startResize} />;
      case "termius":
        return <TermiusShell sidebarW={sidebarW} startResize={startResize} />;
      case "securecrt":
        return <SecureCrtShell initialSidebarW={sidebarW} />;
      case "bento-arc":
        return <BentoArcShell sidebarW={sidebarW} startResize={startResize} />;
      case "noc-deck":
        return <NocDeckShell sidebarW={sidebarW} startResize={startResize} />;
      default:
        return (
          <div className="flex h-full flex-col">
            <Toolbar />
            <TabBar />
            <div className="flex min-h-0 flex-1">
              <div style={{ width: sidebarW }} className="shrink-0 border-r border-navy-700">
                <Sidebar />
              </div>
              <div
                className="w-1 shrink-0 cursor-col-resize bg-transparent transition hover:bg-cyan-500/40"
                onMouseDown={startResize}
              />
              <main className="flex min-w-0 flex-1 flex-col">
                {tabs.length ? (
                  <>
                    <CommandBar />
                    <div className="min-h-0 flex-1">
                      <TerminalGrid />
                    </div>
                  </>
                ) : (
                  <HomeScreen />
                )}
              </main>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="h-full w-full overflow-hidden">
      {renderShell()}

      {dialogs.sessionEditor && <SessionEditor {...dialogs.sessionEditor} />}
      {dialogs.batchSessionEditor && <BatchSessionEditor {...dialogs.batchSessionEditor} />}
      {dialogs.folderEditor && <FolderEditor {...dialogs.folderEditor} />}
      {dialogs.credentials && <CredentialManager />}
      {dialogs.importExport && <ImportExportDialog initial={dialogs.importExport} />}
      {dialogs.knownHosts && <KnownHostsDialog />}
      {dialogs.settings && <SettingsDialog />}
      {dialogs.macros && <MacroEditor />}
      {dialogs.bulkRun && <BulkRunDialog sessionIds={dialogs.bulkRun} />}
      {dialogs.configBackups && <ConfigBackupsDialog initial={dialogs.configBackups} />}
      {dialogs.syntaxColors && <SyntaxColorDialog />}
      {dialogs.about && <AboutDialog />}
      <GuardDialog />
      {!vault.unlocked && <VaultGate />}
      <PromptHost />
      <UpdateNotifier />
      <Toasts />
    </div>
  );
}

function localStorageGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function localStorageSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
}
