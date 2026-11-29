import type { Macro, OsProfile } from "../types";

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2));

const DEFAULTS: [OsProfile, string, string][] = [
  ["linux", "uptime", "uptime"],
  ["linux", "disk", "df -h"],
  ["linux", "memory", "free -m"],
  ["linux", "top procs", "ps aux --sort=-%cpu | head -15"],
  ["linux", "listening", "ss -tulpn"],
  ["linux", "active conns", "ss -ntup state established"],
  ["linux", "last logins", "last -n 15"],
  ["linux", "failed auth", "lastb -n 15 2>/dev/null || journalctl -u ssh -u sshd -n 30 --no-pager 2>/dev/null | grep -iE 'failed|invalid' | tail -15"],
  ["linux", "who online", "w"],
  ["linux", "sudo users", "grep -E '^(sudo|wheel):' /etc/group 2>/dev/null; awk -F: '($3 == 0) {print \"Root UID 0:\", $1}' /etc/passwd"],
  ["linux", "firewall", "(command -v ufw >/dev/null && sudo ufw status verbose) || (command -v firewall-cmd >/dev/null && sudo firewall-cmd --list-all) || sudo iptables -L -n -v | head -30"],
  ["linux", "tmp check", "ls -la /tmp /dev/shm 2>/dev/null; ls -l /proc/*/exe 2>/dev/null | grep -E '\\(deleted\\)|/tmp|/dev/shm' | head -15"],
  ["linux", "suid files", "find /usr -perm -4000 -type f 2>/dev/null | head -25"],
  ["linux", "journal err", "journalctl -p err -n 50 --no-pager"],
  ["cisco_ios", "no paging", "terminal length 0"],
  ["cisco_ios", "int brief", "show ip interface brief"],
  ["cisco_ios", "int status", "show interfaces status"],
  ["cisco_ios", "vlans", "show vlan brief"],
  ["cisco_ios", "cdp", "show cdp neighbors"],
  ["cisco_ios", "version", "show version"],
  ["cisco_ios", "logging", "show logging | last 50"],
  ["cisco_nxos", "no paging", "terminal length 0"],
  ["cisco_nxos", "int brief", "show interface brief"],
  ["cisco_nxos", "vpc", "show vpc brief"],
  ["cisco_nxos", "port-ch", "show port-channel summary"],
  ["cisco_nxos", "lldp", "show lldp neighbors"],
  ["cisco_nxos", "env", "show environment"],
  ["kt_nos", "no paging", "terminal length 0"],
  ["kt_nos", "interfaces", "show interface brief"],
  ["kt_nos", "vlans", "show vlan"],
  ["kt_nos", "ring", "show ring"],
  ["kt_nos", "version", "show version"],
  ["mikrotik", "resources", "/system resource print"],
  ["mikrotik", "interfaces", "/interface print"],
  ["mikrotik", "ip addr", "/ip address print"],
  ["mikrotik", "routes", "/ip route print"],
  ["mikrotik", "log", "/log print"],
];

/** Same defaults the Rust backend seeds into a new vault. */
export function defaultMacros(): Macro[] {
  return DEFAULTS.map(([osProfile, name, command], order) => ({ id: uid(), name, osProfile, command, sendEnter: true, order }));
}

/** Macros visible for a given OS profile (profile-specific first, then global). */
export function macrosFor(macros: Macro[], os: OsProfile | null): Macro[] {
  return macros
    .filter((m) => m.osProfile === null || m.osProfile === os)
    .sort((a, b) => Number(a.osProfile === null) - Number(b.osProfile === null) || a.order - b.order);
}

/** Convert a (possibly multi-line) macro into terminal input. */
export function expandMacro(m: Pick<Macro, "command" | "sendEnter">): string {
  const lines = m.command.replace(/\r\n/g, "\n").split("\n");
  const body = lines.join("\r");
  return m.sendEnter ? body + "\r" : body;
}

/** Merges any built-in default macros that are not already present in the workspace. */
export function mergeMissingDefaultMacros(existing: Macro[]): Macro[] {
  const result = [...existing];
  const defaults = defaultMacros();
  for (const def of defaults) {
    const alreadyExists = result.some(
      (m) => m.osProfile === def.osProfile && (m.name.toLowerCase() === def.name.toLowerCase() || m.command.trim() === def.command.trim())
    );
    if (!alreadyExists) {
      result.push({
        ...def,
        order: result.length,
      });
    }
  }
  return result;
}
