import { describe, expect, it } from "vitest";
import type { Session, Workspace } from "../types";
import { ExitDetector, shouldAutoClose } from "./exitDetect";
import { expandMacro, macrosFor, mergeMissingDefaultMacros } from "./macros";
import { matchesCategory, matchesQuery, matchesStatus, sessionLabel } from "./search";
import { clickSelect, toggleGroup } from "./selection";
import { missingKeys, translate } from "./i18n";
import { UI_LAYOUTS } from "./layouts";
import { telemetry } from "./telemetry";
import { getTheme, getThemesForLayout, THEMES } from "./themes";
import { buildTree, deleteFolder, effectiveCredential, folderPath, moveFolder, moveSessions, recentSessions, shiftFolder, visibleSessionIds } from "./tree";

const S = (p: Partial<Session> & { id: string; host: string }): Session => ({
  name: p.host,
  port: 22,
  protocol: "ssh",
  deviceType: "other",
  osProfile: "generic",
  description: "",
  unit: "",
  floor: "",
  role: "",
  tags: [],
  folderId: null,
  order: 0,
  username: "",
  authMethod: "password",
  credentialId: null,
  jumpHostId: null,
  legacyAlgorithms: false,
  sftpEnabled: false,
  keepaliveSecs: 30,
  autoEnable: true,
  serial: { baudRate: 9600, dataBits: 8, parity: "none", stopBits: 1, flowControl: "none" },
  ...p,
});

const ws = (): Workspace => ({
  version: 1,
  folders: [
    { id: "a", name: "DC", parentId: null, order: 0 },
    { id: "b", name: "Core", parentId: "a", order: 0 },
    { id: "c", name: "Floors", parentId: null, order: 1 },
  ],
  sessions: [
    S({ id: "1", host: "10.0.0.1", folderId: "b", order: 0, deviceType: "core", description: "Server Room", tags: ["nexus"] }),
    S({ id: "2", host: "10.0.0.2", folderId: "b", order: 1, deviceType: "core" }),
    S({ id: "3", host: "10.0.3.1", folderId: "c", order: 0, deviceType: "access", floor: "3", role: "Access" }),
    S({ id: "4", host: "192.168.1.5", folderId: null, order: 0, deviceType: "linux_server" }),
  ],
  macros: [],
});

describe("search", () => {
  it("labels and matches across fields with AND terms", () => {
    const w = ws();
    expect(sessionLabel(w.sessions[2])).toBe("10.0.3.1 (3 / Access)");
    expect(sessionLabel(w.sessions[3])).toBe("192.168.1.5");
    expect(matchesQuery(w.sessions[0], "server nexus", ["DC", "Core"])).toBe(true);
    expect(matchesQuery(w.sessions[0], "server floors", ["DC", "Core"])).toBe(false);
    expect(matchesQuery(w.sessions[0], "dc", ["DC", "Core"])).toBe(true);
    expect(matchesQuery(w.sessions[3], "linux", [])).toBe(true);
    expect(matchesCategory(w.sessions[0], "core")).toBe(true);
    expect(matchesCategory(w.sessions[0], "router")).toBe(false);
    expect(matchesStatus(w.sessions[0], "offline", { "1": false })).toBe(true);
    expect(matchesStatus(w.sessions[0], "online", {})).toBe(false);
  });
});

describe("tree", () => {
  it("builds, prunes and flattens respecting collapsed folders", () => {
    const w = ws();
    const t = buildTree(w, () => true, false);
    expect(t.folders.map((f) => f.folder.name)).toEqual(["DC", "Floors"]);
    expect(t.folders[0].count).toBe(2);
    expect(visibleSessionIds(t, new Set(), false)).toEqual(["4"]);
    expect(visibleSessionIds(t, new Set(["a", "b", "c"]), false)).toEqual(["1", "2", "3", "4"]);
    const filtered = buildTree(w, (s) => s.deviceType === "access", true);
    expect(filtered.folders.map((f) => f.folder.name)).toEqual(["Floors"]);
    expect(folderPath(w, "b")).toEqual(["DC", "Core"]);
  });

  it("moves sessions and folders, preventing cycles", () => {
    let w = moveSessions(ws(), ["2"], "c", "3");
    expect(w.sessions.find((s) => s.id === "2")!.folderId).toBe("c");
    expect(w.sessions.find((s) => s.id === "2")!.order).toBe(0);
    expect(w.sessions.find((s) => s.id === "3")!.order).toBe(1);
    expect(moveFolder(w, "a", "b", null)).toBe(w); // cycle → unchanged
    w = moveFolder(w, "c", "a", null);
    expect(w.folders.find((f) => f.id === "c")!.parentId).toBe("a");
    w = shiftFolder(w, "c", -1);
    const kids = w.folders.filter((f) => f.parentId === "a").sort((x, y) => x.order - y.order);
    expect(kids.map((f) => f.id)).toEqual(["c", "b"]);
    w = deleteFolder(w, "a");
    expect(w.folders.find((f) => f.id === "b")!.parentId).toBe(null);
  });
});

describe("folder credential inheritance & recents", () => {
  it("uses the nearest folder default unless the session has its own", () => {
    const w = ws();
    w.folders.find((f) => f.id === "a")!.defaultCredentialId = "dc-cred";
    const s1 = w.sessions[0]; // in b (child of a)
    expect(effectiveCredential(w, s1)).toEqual({ id: "dc-cred", fromFolder: w.folders.find((f) => f.id === "a") });
    w.folders.find((f) => f.id === "b")!.defaultCredentialId = "core-cred";
    expect(effectiveCredential(w, s1).id).toBe("core-cred");
    expect(effectiveCredential(w, { ...s1, credentialId: "own" })).toEqual({ id: "own", fromFolder: null });
    expect(effectiveCredential(w, w.sessions[3]).id).toBe(null);
  });

  it("orders recent sessions newest first and skips never-connected", () => {
    const w = ws();
    w.sessions[1].lastConnectedAt = 100;
    w.sessions[3].lastConnectedAt = 300;
    w.sessions[2].lastConnectedAt = 200;
    expect(recentSessions(w).map((s) => s.id)).toEqual(["4", "3", "2"]);
    expect(recentSessions(w, 1).map((s) => s.id)).toEqual(["4"]);
  });
});

describe("i18n", () => {
  it("has every English key translated to Persian", () => {
    expect(missingKeys()).toEqual([]);
    expect(translate("fa", "sessions")).toBe("نشست‌ها");
    expect(translate("en", "sessions")).toBe("Sessions");
  });
});

describe("selection", () => {
  const order = ["1", "2", "3", "4"];
  it("supports click, ctrl, shift and group toggles", () => {
    let s = clickSelect({ selected: new Set(), anchor: null }, "2", { ctrl: false, shift: false }, order);
    s = clickSelect(s, "4", { ctrl: false, shift: true }, order);
    expect([...s.selected]).toEqual(["2", "3", "4"]);
    s = clickSelect(s, "3", { ctrl: true, shift: false }, order);
    expect([...s.selected].sort()).toEqual(["2", "4"]);
    s = toggleGroup(s, ["1", "2"]);
    expect([...s.selected].sort()).toEqual(["1", "2", "4"]);
    s = toggleGroup(s, ["1", "2"]);
    expect([...s.selected]).toEqual(["4"]);
  });
});

describe("exit detection", () => {
  it("recognizes exit commands and ctrl+d", () => {
    const d = new ExitDetector();
    d.feed("ls -la\r", 0);
    expect(d.exitRequested(10)).toBe(false);
    d.feed("exiz\x7ft\r", 100);
    expect(d.exitRequested(200)).toBe(true);
    expect(d.exitRequested(100 + 9000)).toBe(false);
    const e = new ExitDetector();
    e.feed("\x04", 0);
    expect(shouldAutoClose(false, e, true, 50)).toBe(true);
    expect(shouldAutoClose(false, new ExitDetector(), true)).toBe(false);
    expect(shouldAutoClose(true, new ExitDetector(), false)).toBe(false);
  });
});

describe("macros", () => {
  it("filters by OS and expands multi-line commands", () => {
    const ms = [
      { id: "a", name: "g", osProfile: null, command: "x", sendEnter: true, order: 0 },
      { id: "b", name: "l", osProfile: "linux" as const, command: "uptime", sendEnter: true, order: 1 },
      { id: "c", name: "c", osProfile: "cisco_ios" as const, command: "show ver", sendEnter: true, order: 0 },
    ];
    expect(macrosFor(ms, "linux").map((m) => m.id)).toEqual(["b", "a"]);
    expect(expandMacro({ command: "conf t\nint gi1/0/1\nshut", sendEnter: true })).toBe("conf t\rint gi1/0/1\rshut\r");
    expect(expandMacro({ command: "partial", sendEnter: false })).toBe("partial");
  });

  it("merges missing default macros without duplicating existing ones", () => {
    const existing = [
      { id: "1", name: "uptime", osProfile: "linux" as const, command: "uptime", sendEnter: true, order: 0 },
    ];
    const merged = mergeMissingDefaultMacros(existing);
    expect(merged.length).toBeGreaterThan(existing.length);
    expect(merged.filter((m) => m.osProfile === "linux" && m.name === "uptime").length).toBe(1);
    expect(merged.some((m) => m.osProfile === "linux" && m.name === "failed auth")).toBe(true);
    expect(merged.some((m) => m.osProfile === "linux" && m.name === "active conns")).toBe(true);
    expect(merged.some((m) => m.osProfile === "linux" && m.name === "firewall")).toBe(true);
  });
});

describe("layouts and themes", () => {
  it("provides 6 distinct UI layouts and at least 10 unique themes per layout", () => {
    expect(UI_LAYOUTS.length).toBe(6);
    const ids = new Set(THEMES.map((t) => t.id));
    expect(ids.size).toBe(THEMES.length);

    for (const layout of UI_LAYOUTS) {
      const themes = getThemesForLayout(layout.id);
      expect(themes.length).toBeGreaterThanOrEqual(10);
      const def = getTheme(layout.defaultThemeId);
      expect(def.id).toBe(layout.defaultThemeId);
      expect(def.layout).toBe(layout.id);
    }
  });
});

describe("telemetry OS & version parsing", () => {
  it("parses Linux VPS os-release, ANSI banners, RAM, Disk, and uptime", () => {
    const id = "test-vps-1";
    telemetry.remove(id);
    telemetry.feedStream(
      id,
      "\x1b[32mPRETTY_NAME=\"Ubuntu 24.04.1 LTS\"\x1b[0m\nLinux vps 6.8.0-45-generic\n 14:22:01 up 12 days,  4:15,  2 users,  load average: 0.50, 0.40, 0.30\nMem:   4096   1024   2048\n/dev/vda1   40G   12G   26G  31% /\n",
    );
    const m = telemetry.get(id);
    expect(m.osVersion).toBe("Ubuntu 24.04.1 LTS");
    expect(m.ramTotalGb).toBe(4);
    expect(m.ramUsedGb).toBe(1);
    expect(m.ramPercent).toBe(25);
    expect(m.diskTotalGb).toBe(40);
    expect(m.diskUsedGb).toBe(12);
    expect(m.diskPercent).toBe(31);
    expect(m.loggedUsers).toBe(2);
    expect(m.uptime).toBe("12d 4h 15m");
    telemetry.remove(id);
  });

  it("parses Cisco IOS / IOS-XE and MikroTik RouterOS versions", () => {
    const ciscoId = "test-cisco-1";
    telemetry.remove(ciscoId);
    telemetry.feedStream(
      ciscoId,
      "Cisco IOS XE Software, Version 17.09.04a\nSW-CORE uptime is 3 weeks, 2 days, 4 hours\nCPU utilization for five seconds: 18%/2%;\n",
    );
    const cm = telemetry.get(ciscoId);
    expect(cm.osVersion).toBe("IOS-XE 17.09.04a");
    expect(cm.cpuPercent).toBe(18);
    expect(cm.uptime).toBe("3 weeks, 2 days");
    telemetry.remove(ciscoId);

    const mtId = "test-mt-1";
    telemetry.remove(mtId);
    telemetry.feedStream(
      mtId,
      "  uptime: 5w2d14h\n  version: 7.16.2 (stable)\n  cpu-load: 14%\n  free-memory: 128.0MiB\n  total-memory: 256.0MiB\n",
    );
    const mm = telemetry.get(mtId);
    expect(mm.osVersion).toBe("RouterOS 7.16.2");
    expect(mm.cpuPercent).toBe(14);
    expect(mm.ramPercent).toBe(50);
    expect(mm.uptime).toBe("5w2d14h");
    telemetry.remove(mtId);
  });
});
