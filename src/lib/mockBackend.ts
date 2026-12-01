// In-browser stand-in for the Rust backend, used by `npm run dev` outside Tauri.
// It simulates the vault, a demo workspace, host-key prompts and fake shells so
// the whole UI can be exercised without a network.
import type { Backend, BackendEvent, Unlisten } from "./ipc";
import {
  DEFAULT_SERIAL,
  type BulkEvent,
  type ConfigMeta,
  type DiffLine,
  type CredentialMeta,
  type Folder,
  type ImportPreview,
  type KnownHost,
  type OsProfile,
  type Session,
  type Settings,
  type SftpEntry,
  type TermEvent,
  type Workspace,
} from "../types";
import { defaultMacros } from "./macros";
import { effectiveCredential } from "./tree";

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function demoWorkspace(): Workspace {
  const f = (id: string, name: string, parentId: string | null, order: number, extra: Partial<Folder> = {}): Folder => ({
    id,
    name,
    parentId,
    order,
    defaultCredentialId: null,
    color: null,
    ...extra,
  });
  const folders = [
    f("dc", "Datacenter", null, 0, { color: "#c084fc" }),
    f("dc-core", "Core", "dc", 0),
    f("dc-dist", "Distribution", "dc", 1),
    f("bldg", "Building A", null, 1, { defaultCredentialId: "cred-net", color: "#34d399" }),
    f("bldg-f1", "Floor 1", "bldg", 0),
    f("bldg-f2", "Floor 2", "bldg", 1),
    f("srv", "Linux Servers", null, 2),
    f("ind", "Industrial", null, 3),
    f("edge", "Edge / Firewalls", null, 4),
  ];
  let order = 0;
  const s = (p: Partial<Session> & Pick<Session, "host" | "name">): Session => ({
    id: uid(),
    port: p.protocol === "telnet" ? 23 : 22,
    protocol: "ssh",
    deviceType: "other",
    osProfile: "generic",
    description: "",
    unit: "",
    floor: "",
    role: "",
    tags: [],
    folderId: null,
    order: order++,
    username: "admin",
    authMethod: "password",
    credentialId: "cred-net",
    jumpHostId: null,
    legacyAlgorithms: false,
    sftpEnabled: false,
    keepaliveSecs: 30,
    autoEnable: true,
    serial: { ...DEFAULT_SERIAL },
    ...p,
  });
  const sessions: Session[] = [
    s({ name: "NX-CORE-01", host: "10.10.0.1", folderId: "dc-core", deviceType: "core", osProfile: "cisco_nxos", description: "Server Room", unit: "IT", floor: "B1", role: "Core-A", tags: ["nexus", "vpc"], legacyAlgorithms: true }),
    s({ name: "NX-CORE-02", host: "10.10.0.2", folderId: "dc-core", deviceType: "core", osProfile: "cisco_nxos", description: "Server Room", unit: "IT", floor: "B1", role: "Core-B", tags: ["nexus", "vpc"], legacyAlgorithms: true }),
    s({ name: "DIST-01", host: "10.20.0.1", folderId: "dc-dist", deviceType: "distribution", osProfile: "cisco_ios", description: "MDF", unit: "IT", floor: "G", role: "Dist", legacyAlgorithms: true }),
    s({ name: "DIST-02", host: "10.20.0.2", folderId: "dc-dist", deviceType: "distribution", osProfile: "cisco_ios", description: "MDF", unit: "IT", floor: "G", role: "Dist", legacyAlgorithms: true }),
    s({ name: "ACC-F1-01", host: "10.30.1.11", folderId: "bldg-f1", deviceType: "access", osProfile: "cisco_ios", description: "IDF-1", unit: "Finance", floor: "1", role: "Access" }),
    s({ name: "ACC-F1-02", host: "10.30.1.12", folderId: "bldg-f1", deviceType: "access", osProfile: "cisco_ios", description: "IDF-1", unit: "HR", floor: "1", role: "Access", credentialId: null }),
    s({ name: "ACC-F2-01", host: "10.30.2.11", folderId: "bldg-f2", deviceType: "access", osProfile: "cisco_ios", description: "IDF-2", unit: "Engineering", floor: "2", role: "Access", protocol: "telnet", port: 23, authMethod: "pty_interactive" }),
    s({ name: "web01", host: "192.168.50.10", folderId: "srv", deviceType: "linux_server", osProfile: "linux", description: "Nginx", unit: "Web", role: "Frontend", sftpEnabled: true, credentialId: "cred-linux", username: "deploy" }),
    s({ name: "db01", host: "192.168.50.20", folderId: "srv", deviceType: "linux_server", osProfile: "linux", description: "PostgreSQL 16", unit: "Data", role: "Primary", sftpEnabled: true, credentialId: "cred-linux", username: "deploy" }),
    s({ name: "bastion", host: "192.168.50.2", folderId: "srv", deviceType: "linux_server", osProfile: "linux", description: "Jump host", role: "Bastion", sftpEnabled: true, credentialId: "cred-linux", username: "deploy" }),
    s({ name: "KT-RING-01", host: "192.0.2.21", folderId: "ind", deviceType: "industrial", osProfile: "kt_nos", description: "Production line 1", unit: "Plant", floor: "Hall 3", role: "Ring master", authMethod: "pty_interactive", legacyAlgorithms: true }),
    s({ name: "KT-RING-02", host: "192.0.2.22", folderId: "ind", deviceType: "industrial", osProfile: "kt_nos", description: "Production line 1", unit: "Plant", floor: "Hall 3", role: "Ring member", authMethod: "pty_interactive", legacyAlgorithms: true }),
    s({ name: "FW-EDGE", host: "203.0.113.1", folderId: "edge", deviceType: "router_firewall", osProfile: "generic", description: "Internet edge", role: "Firewall" }),
    s({ name: "MT-BRANCH", host: "10.99.0.1", folderId: "edge", deviceType: "mikrotik", osProfile: "mikrotik", description: "Branch office", role: "CPE" }),
    s({ name: "Console-COM3", host: "COM3", port: 0, protocol: "serial", folderId: "dc", deviceType: "access", osProfile: "cisco_ios", description: "Console cable", role: "Out-of-band", authMethod: "pty_interactive" }),
  ];
  const bastion = sessions.find((x) => x.name === "bastion")!;
  sessions.find((x) => x.name === "db01")!.jumpHostId = bastion.id;
  return { version: 1, folders, sessions, macros: defaultMacros() };
}

const PROMPTS: Record<OsProfile, (s: Session) => string> = {
  linux: (s) => `\x1b[1;32m${s.username || "user"}@${s.name}\x1b[0m:\x1b[1;34m~\x1b[0m$ `,
  cisco_ios: (s) => `${s.name}#`,
  cisco_nxos: (s) => `${s.name}# `,
  kt_nos: (s) => `${s.name}# `,
  mikrotik: (s) => `[${s.username}@${s.name}] > `,
  generic: (s) => `${s.name}> `,
};

function fakeOutput(cmd: string, s: Session): string {
  const c = cmd.trim();
  if (!c) return "";
  if (/^show ip int(erface)? br(ief)?$|^show int(erface)? br(ief)?$/i.test(c))
    return [
      "Interface              IP-Address      OK? Method Status                Protocol",
      "Vlan1                  unassigned      YES NVRAM  administratively down down",
      `Vlan10                 ${s.host}       YES NVRAM  up                    up`,
      "GigabitEthernet1/0/1   unassigned      YES unset  up                    up",
      "GigabitEthernet1/0/2   unassigned      YES unset  down                  down",
      "TenGigabitEthernet1/1/1 unassigned     YES unset  up                    up",
      "Port-channel1          unassigned      YES unset  up                    up",
    ].join("\r\n");
  if (/^show ver/i.test(c)) return `Cisco IOS Software, Version 17.9.4a\r\n${s.name} uptime is 41 weeks, 2 days\r\nSystem returned to ROM by power-on`;
  if (/^show vlan/i.test(c)) return "VLAN Name                             Status    Ports\r\n---- -------------------------------- --------- -------\r\n1    default                          active    Gi1/0/3, Gi1/0/4\r\n10   USERS                            active    Gi1/0/1\r\n99   MGMT                             active";
  if (/^show log/i.test(c)) return "%LINK-3-UPDOWN: Interface GigabitEthernet1/0/2, changed state to down\r\n%SYS-5-CONFIG_I: Configured from console by admin on vty0 (10.0.0.5)\r\n%AUTHMGR-5-FAIL: Authorization failed for client (0050.5687.aa01) on Gi1/0/7";
  if (/^terminal length/i.test(c)) return "";
  if (c === "uptime") return " 14:32:11 up 87 days,  3:12,  2 users,  load average: 0.12, 0.30, 0.28";
  if (c === "df -h") return "Filesystem      Size  Used Avail Use% Mounted on\r\n/dev/sda1        98G   41G   53G  44% /\r\ntmpfs           3.9G     0  3.9G   0% /dev/shm";
  if (c === "free -m") return "               total        used        free      shared  buff/cache   available\r\nMem:            7951        2210        3120          12        2620        5440";
  if (c === "ls") return "\x1b[1;34mapp\x1b[0m  \x1b[1;34mlogs\x1b[0m  backup.tar.gz  notes.txt";
  if (c.startsWith("systemctl status")) return "● nginx.service - A high performance web server\r\n     Loaded: loaded (/lib/systemd/system/nginx.service; enabled)\r\n     Active: active (running) since Mon 2026-11-02 08:11:02 UTC";
  if (c.startsWith("/system resource")) return "uptime: 3w2d4h\r\nversion: 7.16 (stable)\r\ncpu-load: 3%\r\nfree-memory: 812.4MiB";
  if (c.startsWith("/interface")) return "Flags: R - RUNNING\r\n #   NAME     TYPE   MTU\r\n 0 R ether1   ether  1500\r\n 1   ether2   ether  1500\r\n 2 R bridge1  bridge 1500";
  if (c.startsWith("ping")) return "PING 8.8.8.8: 56 data bytes\r\n64 bytes from 8.8.8.8: icmp_seq=0 ttl=117 time=14.2 ms\r\nRequest timeout for icmp_seq 1";
  if (s.osProfile === "linux") return `bash: ${c.split(" ")[0]}: command not found`;
  return `% Invalid input detected at '^' marker.`;
}

function fakeFs(): Record<string, SftpEntry[]> {
  const e = (dir: string, name: string, isDir: boolean, size = 0): SftpEntry => ({
    name,
    path: `${dir === "/" ? "" : dir}/${name}`,
    isDir,
    size,
    mtime: 1764000000,
    permissions: isDir ? "drwxr-xr-x" : "-rw-r--r--",
  });
  return {
    "/home/deploy": [e("/home/deploy", "app", true), e("/home/deploy", "logs", true), e("/home/deploy", "backup.tar.gz", false, 73400320), e("/home/deploy", "notes.txt", false, 1520)],
    "/home/deploy/app": [e("/home/deploy/app", "server.js", false, 8400), e("/home/deploy/app", "package.json", false, 912)],
    "/home/deploy/logs": [e("/home/deploy/logs", "access.log", false, 2400100), e("/home/deploy/logs", "error.log", false, 34100)],
  };
}

export function createMockBackend(): Backend {
  let vaultExists = false;
  let unlocked = false;
  let master = "";
  let workspace = demoWorkspace();
  let credentials: CredentialMeta[] = [
    { id: "cred-net", name: "Network admins", username: "admin", hasPassword: true, hasPrivateKey: false, hasPassphrase: false, hasEnablePassword: true, shared: true, notes: "" },
    { id: "cred-linux", name: "Linux deploy key", username: "deploy", hasPassword: false, hasPrivateKey: true, hasPassphrase: true, hasEnablePassword: false, shared: true, notes: "" },
  ];
  let settings: Settings = {
    autoLockMinutes: 15,
    keychainEnabled: false,
    clipboardClearSecs: 20,
    highlightEnabled: true,
    autoCloseOnExit: true,
    fontSize: 14,
    watermarkEnabled: true,
    transcriptDir: null,
    probeIntervalSecs: 60,
    language: "fa",
    dangerGuard: "multiexec",
    backupIntervalHours: 0,
    backupKeep: 30,
    uiLayout: "nexterm",
    theme: "navy",
    twoFactorEnabled: false,
    twoFactorSecret: null,
  };
  const configs: { meta: ConfigMeta; text: string }[] = [];
  const backupRuns: Record<string, number> = {};
  const knownHosts: KnownHost[] = [
    { host: "10.10.0.2", port: 22, algorithm: "ssh-rsa", fingerprint: "SHA256:OLDoldOLDoldOLDoldOLDoldOLDoldOLDoldOLDold12", addedAt: 1760000000, lastSeen: 1760000000 },
  ];
  const listeners = new Map<string, Set<(p: unknown) => void>>();
  const emit = (event: BackendEvent, payload: unknown) => listeners.get(event)?.forEach((cb) => cb(payload));
  const prompts = new Map<string, (a: { accept: boolean; values: string[] }) => void>();
  const ask = (event: BackendEvent, payload: Record<string, unknown>) =>
    new Promise<{ accept: boolean; values: string[] }>((resolve) => {
      const id = uid();
      prompts.set(id, resolve);
      emit(event, { ...payload, id });
    });

  interface Conn {
    session: Session;
    line: string;
    onEvent: (e: TermEvent) => void;
    closed: boolean;
  }
  const conns = new Map<string, Conn>();
  const fs = fakeFs();

  const send = (c: Conn, data: string) => !c.closed && c.onEvent({ type: "data", data });
  const close = (c: Conn, reason: string, clean: boolean) => {
    if (c.closed) return;
    c.closed = true;
    c.onEvent({ type: "closed", reason, clean, exitStatus: clean ? 0 : null });
  };

  // Same drunken-bishop walk as the Rust side, over a fake digest (preview only).
  const fakeRandomart = (host: string, algorithm: string) => {
    const field = Array.from({ length: 17 }, () => new Array(9).fill(0));
    let x = 8;
    let y = 4;
    for (let i = 0; i < 32; i++) {
      let b = (host.charCodeAt(i % host.length) * 31 + i * 17) & 255;
      for (let k = 0; k < 4; k++) {
        x = Math.min(16, Math.max(0, x + (b & 1 ? 1 : -1)));
        y = Math.min(8, Math.max(0, y + (b & 2 ? 1 : -1)));
        if (field[x][y] < 14) field[x][y]++;
        b >>= 2;
      }
    }
    field[8][4] = 15;
    field[x][y] = 16;
    const sym = " .o+=*BOX@%&#/^SE";
    const title = algorithm.includes("ed25519") ? "[ED25519 256]" : "[RSA 2048]";
    const frame = (l: string) => "+" + "-".repeat(Math.floor((17 - l.length) / 2)) + l + "-".repeat(17 - l.length - Math.floor((17 - l.length) / 2)) + "+";
    const rows = Array.from({ length: 9 }, (_, r) => "|" + field.map((col) => sym[col[r]]).join("") + "|");
    return [frame(title), ...rows, frame("[SHA256]")].join("\n");
  };

  const fakeFingerprint = (host: string) =>
    "SHA256:" + btoa(host.repeat(8)).replace(/[^A-Za-z0-9]/g, "").slice(0, 43);

  async function connect(id: string, c: Conn) {
    const s = c.session;
    if (s.protocol === "serial") {
      const sc = s.serial;
      c.onEvent({ type: "status", state: "connecting", message: `Opening ${s.host} at ${sc.baudRate} baud…` });
      await sleep(200);
      c.onEvent({ type: "status", state: "connected", message: `${s.host} ${sc.baudRate} ${sc.dataBits}${sc.parity[0].toUpperCase()}${sc.stopBits}` });
      send(c, `\r\n${s.name} con0 is now available\r\n\r\nPress RETURN to get started.\r\n\r\nUser Access Verification\r\n\r\nUsername: admin\r\nPassword: \r\n${s.name}>enable\r\nPassword: \r\n`);
      send(c, PROMPTS[s.osProfile](s));
      return;
    }
    c.onEvent({ type: "status", state: "connecting", message: `Connecting to ${s.host}:${s.port}…` });
    await sleep(350);
    if (s.host.startsWith("203.")) {
      c.onEvent({ type: "status", state: "error", message: `${s.host}: connection timed out` });
      return close(c, `connection to ${s.host}:${s.port} timed out`, false);
    }
    if (s.protocol === "ssh") {
      const fp = fakeFingerprint(s.host);
      const algorithm = s.legacyAlgorithms ? "ssh-rsa" : "ssh-ed25519";
      const known = knownHosts.find((k) => k.host === s.host && k.port === s.port);
      if (!known || known.fingerprint !== fp) {
        const check = known ? { status: "changed", oldAlgorithm: known.algorithm, oldFingerprint: known.fingerprint } : { status: "unknown" };
        const a = await ask("hostkey-prompt", { host: s.host, port: s.port, algorithm, fingerprint: fp, check, randomart: fakeRandomart(s.host, algorithm) });
        if (!a.accept) {
          c.onEvent({ type: "status", state: "error", message: `host key for ${s.host} was not accepted` });
          return close(c, `host key for ${s.host} was not accepted`, false);
        }
        if (a.values[0] !== "once") {
          const idx = knownHosts.findIndex((k) => k.host === s.host && k.port === s.port);
          if (idx >= 0) knownHosts.splice(idx, 1);
          knownHosts.push({ host: s.host, port: s.port, algorithm, fingerprint: fp, addedAt: Date.now() / 1000, lastSeen: Date.now() / 1000 });
        }
      }
      c.onEvent({ type: "status", state: "authenticating", message: `Authenticating to ${s.host}…` });
      if (!effectiveCredential(workspace, s).id) {
        const a = await ask("auth-prompt", { connId: id, title: `${s.username}@${s.host}`, instructions: "", prompts: [{ prompt: "Password:", echo: false }] });
        if (!a.accept) {
          c.onEvent({ type: "status", state: "error", message: "authentication cancelled" });
          return close(c, "authentication cancelled", false);
        }
      }
      await sleep(250);
    }
    c.onEvent({ type: "status", state: "connected", message: `Connected to ${s.host}` });
    if (s.osProfile === "linux") {
      send(c, `Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-45-generic x86_64)\r\n\r\nLast login: Thu Nov 26 09:12:44 2026 from 10.0.0.5\r\n`);
    } else if (s.authMethod === "pty_interactive") {
      send(c, `\r\nUser Access Verification\r\n\r\nUsername: admin\r\nPassword: \r\n`);
    } else if (s.osProfile === "mikrotik") {
      send(c, "\r\n  MMM      MMM       KKK                          TTTTTTTTTTT      KKK\r\n  MikroTik RouterOS 7.16 (c) 1999-2026       https://www.mikrotik.com/\r\n\r\n");
    } else {
      send(c, `\r\n${s.name} — authorized access only\r\n\r\n`);
    }
    // Simulated auto-enable for Cisco-like devices with an enable secret.
    if (s.autoEnable && s.osProfile === "cisco_ios" && credentials.find((x) => x.id === s.credentialId)?.hasEnablePassword) {
      send(c, `${s.name}>enable\r\nPassword: \r\n`);
    }
    send(c, PROMPTS[s.osProfile](s));
  }

  function fakeConfig(s: Session, run: number): string {
    if (s.osProfile === "mikrotik")
      return `# ${run ? "2026-11-28" : "2026-11-27"} 09:00:00 by RouterOS 7.16\n/interface bridge\nadd name=bridge1\n/ip address\nadd address=${s.host}/24 interface=bridge1\n/system identity\nset name=${s.name}`;
    const lines = [
      "Building configuration...",
      "",
      `Current configuration : ${4000 + run * 37} bytes`,
      "!",
      `! Last configuration change at 0${run}:00:00 UTC`,
      "version 17.9",
      `hostname ${s.name}`,
      "!",
      "enable secret 9 $9$abcdefghijklmn",
      "username admin privilege 15 secret 9 $9$opqrstuvwxyz",
      "!",
      "vlan 10",
      " name USERS",
      "vlan 99",
      " name MGMT",
      "!",
      "interface GigabitEthernet1/0/1",
      run >= 1 ? " description uplink-to-core (changed)" : " description uplink",
      " switchport mode trunk",
      "!",
      "interface GigabitEthernet1/0/2",
      " switchport access vlan 10",
      ...(run >= 1 ? [" shutdown"] : []),
      "!",
      `interface Vlan99`,
      ` ip address ${s.host} 255.255.255.0`,
      "!",
      "ip route 0.0.0.0 0.0.0.0 10.0.0.254",
      "ntp server 10.0.0.1",
      "end",
    ];
    return lines.join("\n");
  }

  function simpleDiff(a: string, b: string): DiffLine[] {
    const x = a.split("\n").filter((l) => !/^(Building configuration|Current configuration|! Last configuration change|# \d{4}-\d\d-\d\d)/.test(l));
    const y = b.split("\n").filter((l) => !/^(Building configuration|Current configuration|! Last configuration change|# \d{4}-\d\d-\d\d)/.test(l));
    const dp = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const out: DiffLine[] = [];
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) out.push({ kind: "same", text: x[i++], oldNo: i, newNo: ++j });
      else if (j < y.length && (i >= x.length || dp[i][j + 1] >= dp[i + 1][j])) out.push({ kind: "added", text: y[j++], oldNo: null, newNo: j });
      else out.push({ kind: "removed", text: x[i++], oldNo: i, newNo: null });
    }
    return out;
  }

  function input(c: Conn, data: string) {
    const s = c.session;
    for (const ch of data) {
      if (ch === "\r") {
        const cmd = c.line;
        c.line = "";
        send(c, "\r\n");
        if (/^(exit|logout|quit)$/i.test(cmd.trim())) {
          send(c, "logout\r\n");
          setTimeout(() => close(c, "session ended", true), 120);
          return;
        }
        const out = fakeOutput(cmd, s);
        if (out) send(c, out + "\r\n");
        send(c, PROMPTS[s.osProfile](s));
      } else if (ch === "\x04" && c.line === "") {
        send(c, "logout\r\n");
        setTimeout(() => close(c, "session ended", true), 120);
        return;
      } else if (ch === "\x7f") {
        if (c.line.length) {
          c.line = c.line.slice(0, -1);
          send(c, "\b \b");
        }
      } else if (ch === "\x15") {
        c.line = "";
        send(c, "\x1b[2K\r" + PROMPTS[s.osProfile](s));
      } else if (ch === "\x03") {
        c.line = "";
        send(c, "^C\r\n" + PROMPTS[s.osProfile](s));
      } else if (ch >= " ") {
        c.line += ch;
        send(c, ch);
      }
    }
  }

  const askPath = async (title: string, def = "") => window.prompt(`${title}\n(mock backend: type a path)`, def) || null;

  const preview = (): ImportPreview => ({
    source: "Mock",
    newFolders: 1,
    newSessions: 2,
    updatedSessions: 1,
    unchangedSessions: 3,
    removedSessions: 0,
    newMacros: 0,
    newCredentials: 0,
    updatedCredentials: 0,
    items: [
      { name: "imported-sw-1", host: "10.40.0.1", folder: "Imported", action: "new" },
      { name: "imported-sw-2", host: "10.40.0.2", folder: "Imported", action: "new" },
      { name: "DIST-01", host: "10.20.0.1", folder: "Datacenter/Distribution", action: "update" },
    ],
    warnings: ["'rdp-box': session type #91 is not SSH/Telnet/SFTP, skipped"],
  });

  return {
    isMock: true,
    vaultStatus: async () => ({ exists: vaultExists, unlocked, keychainEnabled: settings.keychainEnabled }),
    vaultCreate: async (m) => {
      if (m.length < 8) throw { code: "validation", message: "master password must be at least 8 characters" };
      await sleep(300);
      master = m;
      vaultExists = true;
      unlocked = true;
    },
    vaultUnlock: async (m) => {
      await sleep(300);
      if (m !== master) throw { code: "invalid_password", message: "invalid password or corrupted data" };
      unlocked = true;
    },
    vaultUnlockKeychain: async () => {
      if (!settings.keychainEnabled) throw { code: "keychain", message: "keychain unlock is disabled" };
      unlocked = true;
    },
    vaultLock: async () => {
      unlocked = false;
      emit("vault-locked", null);
    },
    vaultChangePassword: async (o, n) => {
      if (o !== master) throw { code: "invalid_password", message: "invalid password or corrupted data" };
      master = n;
    },
    settingsGet: async () => settings,
    settingsSet: async (s) => {
      settings = s;
    },
    touchActivity: async () => {},
    workspaceGet: async () => structuredClone(workspace),
    workspaceSave: async (ws) => {
      workspace = structuredClone(ws);
    },
    credentialsList: async () => credentials,
    credentialSave: async (input) => {
      const meta: CredentialMeta = {
        id: input.id || uid(),
        name: input.name,
        username: input.username,
        hasPassword: !!input.password || (credentials.find((c) => c.id === input.id)?.hasPassword ?? false),
        hasPrivateKey: !!(input.privateKey || input.privateKeyPath) || (credentials.find((c) => c.id === input.id)?.hasPrivateKey ?? false),
        hasPassphrase: !!input.passphrase,
        hasEnablePassword: !!input.enablePassword,
        shared: input.shared,
        notes: input.notes,
      };
      for (const f of input.clear ?? []) {
        if (f === "password") meta.hasPassword = false;
        if (f === "privateKey") meta.hasPrivateKey = false;
      }
      credentials = [...credentials.filter((c) => c.id !== meta.id), meta].sort((a, b) => a.name.localeCompare(b.name));
      return meta;
    },
    credentialDelete: async (id) => {
      credentials = credentials.filter((c) => c.id !== id);
      return true;
    },
    credentialCopySecret: async () => {},
    knownHostsList: async () => [...knownHosts],
    knownHostsRemove: async (host, port) => {
      const i = knownHosts.findIndex((k) => k.host === host && k.port === port);
      if (i >= 0) knownHosts.splice(i, 1);
      return i >= 0;
    },
    exportBackup: async () => {
      await sleep(400);
    },
    exportPlain: async () => {},
    importPreview: async () => ({ token: uid(), kind: "mobaxterm", preview: preview() }),
    importApply: async () => preview(),
    importDiscard: async () => {},
    defaultSshConfigPath: async () => "C:\\Users\\demo\\.ssh\\config",
    terminalOpen: async (sessionId, _cols, _rows, onEvent, _overrideUsername) => {
      const session = workspace.sessions.find((s) => s.id === sessionId);
      if (!session) throw { code: "not_found", message: "session not found" };
      const effectiveSession = _overrideUsername ? { ...session, username: _overrideUsername } : session;
      const id = uid();
      const c: Conn = { session: effectiveSession, line: "", onEvent, closed: false };
      conns.set(id, c);
      void connect(id, c);
      return id;
    },
    terminalAttach: async (connId, _cols, _rows, onEvent) => {
      const c = conns.get(connId);
      if (c) c.onEvent = onEvent;
      setTimeout(() => onEvent({ type: "status", state: "connected", message: "attached" }), 50);
      return connId;
    },
    terminalWrite: async (connId, data) => {
      const c = conns.get(connId);
      if (c && !c.closed) input(c, data);
    },
    terminalBroadcast: async (ids, data) => {
      for (const id of ids) {
        const c = conns.get(id);
        if (c && !c.closed) input(c, data);
      }
    },
    terminalResize: async () => {},
    terminalClose: async (connId) => {
      const c = conns.get(connId);
      if (c) close(c, "closed", true);
      conns.delete(connId);
    },
    promptRespond: async (id, answer) => {
      const r = prompts.get(id);
      prompts.delete(id);
      r?.(answer);
      return !!r;
    },
    transcriptStart: async (connId) => ({ path: `C:\\Users\\demo\\AppData\\Roaming\\PulseTerm\\logs\\${connId.slice(0, 8)}.log` }),
    transcriptStop: async () => true,
    probeHosts: async (targets) => {
      await sleep(200);
      return Object.fromEntries(targets.map((t) => [t.id, !t.host.startsWith("203.") && !t.host.endsWith(".22")]));
    },
    pingHost: async (host) => {
      await sleep(300);
      return {
        success: true,
        output: `PING ${host} (127.0.0.1) 56(84) bytes of data.\n64 bytes from 127.0.0.1: icmp_seq=1 ttl=64 time=0.045 ms\n64 bytes from 127.0.0.1: icmp_seq=2 ttl=64 time=0.042 ms\n\n--- ${host} ping statistics ---\n2 packets transmitted, 2 received, 0% packet loss`,
      };
    },
    sftpList: async (_connId, path) => {
      const p = path || "/home/deploy";
      return { path: p, entries: fs[p] ?? [] };
    },
    sftpDownload: async (connId, remote) => {
      const id = uid();
      const total = 5_000_000;
      for (let done = 0; done <= total; done += 1_000_000) {
        await sleep(120);
        emit("sftp-progress", { transferId: id, connId, name: remote.split("/").pop(), direction: "download", done, total, finished: done >= total, error: null });
      }
      return id;
    },
    sftpUpload: async (connId, local) => {
      const id = uid();
      emit("sftp-progress", { transferId: id, connId, name: local.split(/[\\/]/).pop(), direction: "upload", done: 1, total: 1, finished: true, error: null });
      return id;
    },
    sftpMkdir: async (_c, path) => {
      const dir = path.slice(0, path.lastIndexOf("/")) || "/";
      const name = path.slice(path.lastIndexOf("/") + 1);
      (fs[dir] ??= []).unshift({ name, path, isDir: true, size: 0, mtime: Date.now() / 1000, permissions: "drwxr-xr-x" });
      fs[path] = [];
    },
    sftpRemove: async (_c, path) => {
      for (const k of Object.keys(fs)) fs[k] = fs[k].filter((e) => e.path !== path);
    },
    sftpRename: async (_c, from, to) => {
      for (const k of Object.keys(fs))
        fs[k] = fs[k].map((e) => (e.path === from ? { ...e, path: to, name: to.slice(to.lastIndexOf("/") + 1) } : e));
    },
    bulkRun: async (ids, commands, _timeout, onEvent) => {
      const ev = (sessionId: string, p: Partial<BulkEvent>): BulkEvent => ({
        sessionId,
        status: "running",
        results: [],
        warnings: [],
        error: null,
        durationMs: 0,
        meta: null,
        ...p,
      });
      for (const id of ids) {
        const s = workspace.sessions.find((x) => x.id === id);
        if (!s) continue;
        onEvent(ev(id, {}));
        void (async () => {
          const t = 300 + Math.random() * 900;
          await sleep(t);
          if (s.host.startsWith("203.")) return onEvent(ev(id, { status: "error", error: "connection timed out", durationMs: t }));
          if (s.protocol === "serial") return onEvent(ev(id, { status: "error", error: "bulk runs are not available for serial consoles", durationMs: t }));
          onEvent(ev(id, { status: "ok", durationMs: Math.round(t), results: commands.map((command) => ({ command, output: fakeOutput(command, s).replace(/\x1b\[[0-9;]*m/g, "").replace(/\r\n/g, "\n") })) }));
        })();
      }
    },
    configBackupRun: async (ids, onEvent) => {
      const targets = ids.length ? ids : workspace.sessions.filter((s) => ["cisco_ios", "cisco_nxos", "kt_nos", "mikrotik"].includes(s.osProfile) && s.protocol !== "serial").map((s) => s.id);
      const summary = { changed: 0, unchanged: 0, failed: 0 };
      await Promise.all(
        targets.map(async (id) => {
          const s = workspace.sessions.find((x) => x.id === id)!;
          onEvent({ sessionId: id, status: "running", results: [], warnings: [], error: null, durationMs: 0, meta: null });
          await sleep(300 + Math.random() * 700);
          if (s.host.startsWith("203.") || !["cisco_ios", "cisco_nxos", "kt_nos", "mikrotik"].includes(s.osProfile)) {
            summary.failed++;
            return onEvent({ sessionId: id, status: "error", results: [], warnings: [], error: s.host.startsWith("203.") ? "connection timed out" : "no config command for this OS profile", durationMs: 500, meta: null });
          }
          const run = Math.min(backupRuns[id] ?? 0, 1);
          backupRuns[id] = (backupRuns[id] ?? 0) + 1;
          const text = fakeConfig(s, run);
          const prev = configs.filter((c) => c.meta.sessionId === id).sort((a, b) => b.meta.takenAt - a.meta.takenAt)[0];
          const changed = !prev || simpleDiff(prev.text, text).some((l) => l.kind !== "same");
          let meta = prev?.meta;
          if (changed) {
            const d = prev ? simpleDiff(prev.text, text) : [];
            meta = {
              id: uid(),
              sessionId: id,
              takenAt: Math.floor(Date.now() / 1000) + configs.length,
              command: s.osProfile === "mikrotik" ? "/export" : "show running-config",
              hash: Math.random().toString(16).slice(2, 18),
              lines: text.split("\n").length,
              bytes: text.length,
              added: d.filter((l) => l.kind === "added").length,
              removed: d.filter((l) => l.kind === "removed").length,
            };
            configs.push({ meta, text });
            summary.changed++;
          } else summary.unchanged++;
          onEvent({ sessionId: id, status: changed ? "changed" : "unchanged", results: [], warnings: [], error: null, durationMs: 600, meta: meta ?? null });
        }),
      );
      return summary;
    },
    configBackupList: async () => configs.map((c) => c.meta),
    configBackupGet: async (id) => {
      const c = configs.find((x) => x.meta.id === id);
      if (!c) throw { code: "not_found", message: "backup not found" };
      return c;
    },
    configBackupDiff: async (a, b) => simpleDiff(configs.find((x) => x.meta.id === a)!.text, configs.find((x) => x.meta.id === b)!.text),
    configBackupDelete: async (id) => {
      const i = configs.findIndex((c) => c.meta.id === id);
      if (i >= 0) configs.splice(i, 1);
      return i >= 0;
    },
    serialPortsList: async () => [
      { name: "COM3", description: "Prolific USB-to-Serial Comm Port" },
      { name: "COM4", description: "FTDI FT232R USB UART" },
    ],
    saveTextFile: async () => {},
    on: async <T,>(event: BackendEvent, cb: (p: T) => void): Promise<Unlisten> => {
      const set = listeners.get(event) ?? new Set();
      set.add(cb as (p: unknown) => void);
      listeners.set(event, set);
      return () => set.delete(cb as (p: unknown) => void);
    },
    pickOpenFile: (title) => askPath(title, "C:\\Users\\demo\\Desktop\\sessions.mxtsessions"),
    pickSaveFile: (title, def) => askPath(title, def),
    pickDirectory: (title) => askPath(title, "C:\\Users\\demo\\Downloads"),
    confirm: async (message) => window.confirm(message),
    setFullscreen: async (on) => {
      if (on) await document.documentElement.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    },
    isFullscreen: async () => !!document.fullscreenElement,
    minimizeWindow: async () => {},
    toggleMaximizeWindow: async () => false,
    isWindowMaximized: async () => false,
    detachWindow: async () => {},
    closeCurrentWindow: async () => {},
    checkTabBarDock: async () => false,
    emitEvent: async () => {},
    updateCheck: async () => ({
      currentVersion: "0.4.18",
      latestVersion: "0.4.18",
      available: false,
      releaseName: "v0.4.18",
      releaseNotes: "",
      publishedAt: "",
      htmlUrl: "https://github.com/bozorgi2022/nexterm/releases",
      assetName: null,
      assetUrl: null,
      assetSize: 0,
      checksumsUrl: null,
    }),
    updateInstall: async () => "Mock update installed",
  };
}
