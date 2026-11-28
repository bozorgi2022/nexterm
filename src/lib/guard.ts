// Dangerous-command guard: holds back the Enter key for commands that can take a
// device or service down, until the user confirms. Most valuable with MultiExec,
// where one keystroke hits many devices.

export type GuardMode = "multiexec" | "always" | "off";

interface Rule {
  re: RegExp;
  label: string;
}

export const DANGER_RULES: Rule[] = [
  { re: /^\s*(sudo\s+)?(reload|reboot|halt|poweroff)\b/i, label: "Reboot / power off" },
  { re: /^\s*(sudo\s+)?(shutdown|init\s+[06]|systemctl\s+(reboot|poweroff|halt))\b(?!\s*-c)/i, label: "System shutdown / reboot" },
  { re: /^\s*shut(down)?\s*$/i, label: "Interface shutdown (in config mode)" },
  { re: /^\s*(write\s+erase|erase\s+(startup-config|nvram:|flash:|bootflash:|\/all))/i, label: "Erase configuration / storage" },
  { re: /^\s*(delete|del)\s+(\/force\s+|\/recursive\s+)*(flash|bootflash|nvram|slot\d|disk\d|usb\d)/i, label: "Delete files on flash" },
  { re: /^\s*format\s+\S+/i, label: "Format storage" },
  { re: /^\s*(no\s+(router\s+\S+|vlan\s+\S+|interface\s+\S+|ip\s+routing|spanning-tree\s+vlan|feature\s+\S+|vpc\s+domain)|default\s+interface)/i, label: "Removes routing / VLAN / interface configuration" },
  { re: /^\s*clear\s+(ip\s+bgp|bgp|ip\s+ospf\s+process|ip\s+route\s+\*|line\s+)/i, label: "Resets routing sessions / lines" },
  { re: /^\s*crypto\s+key\s+zeroize/i, label: "Destroys SSH host keys" },
  { re: /^\s*(configure\s+replace|boot\s+system)\b/i, label: "Replaces config / changes boot image" },
  { re: /^\s*\/system\s+(reboot|shutdown|reset-configuration|routerboard\s+upgrade)/i, label: "MikroTik reboot / reset" },
  { re: /^\s*\/(interface|ip\s+address)\s+(disable|remove)\b/i, label: "MikroTik interface / address removal" },
  { re: /(^|[;&|]\s*)(sudo\s+)?rm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|-r\s+-f|-f\s+-r)[a-z]*\s/i, label: "Recursive forced delete (rm -rf)" },
  { re: /(^|[;&|]\s*)(sudo\s+)?(mkfs(\.\w+)?|wipefs|fdisk|parted)\b/i, label: "Disk partition / format" },
  { re: /(^|[;&|]\s*)(sudo\s+)?dd\s+.*\bof=\/dev\//i, label: "Raw write to a block device" },
  { re: /(^|[;&|]\s*)(sudo\s+)?(iptables|ip6tables|nft)\s+(-F|--flush|flush\s+ruleset)/i, label: "Flush firewall rules" },
  { re: /(^|[;&|]\s*)(sudo\s+)?(ifdown|ip\s+link\s+set\s+\S+\s+down)\b/i, label: "Takes a network interface down" },
  { re: /(^|[;&|]\s*)(sudo\s+)?systemctl\s+(stop|restart|disable)\s+(ssh|sshd|network|networking|NetworkManager|systemd-networkd)\b/i, label: "Stops remote access / networking" },
];

/** Label of the first matching rule, or null if the line looks safe. */
export function dangerOf(line: string): string | null {
  const l = line.replace(/\u0000/g, "");
  if (!l.trim()) return null;
  return DANGER_RULES.find((r) => r.re.test(l))?.label ?? null;
}

export interface HeldInput {
  /** Text that can be sent right away (the command, without its Enter). */
  safe: string;
  /** Text held back until confirmation (starts with the Enter). */
  rest: string;
  line: string;
  label: string;
}

/**
 * Simulate line editing over `data` starting from `currentLine`; stop at the first
 * Enter that would submit a dangerous line.
 */
export function scanInput(currentLine: string, data: string): HeldInput | null {
  let line = currentLine;
  for (let i = 0; i < data.length; i++) {
    const ch = data[i];
    if (ch === "\r" || ch === "\n") {
      const label = dangerOf(line);
      if (label) return { safe: data.slice(0, i), rest: data.slice(i), line: line.trim(), label };
      line = "";
    } else if (ch === "\x7f" || ch === "\b") line = line.slice(0, -1);
    else if (ch === "\x03" || ch === "\x15") line = "";
    else if (ch === "\x1b") line = "\u0000"; // history recall / cursor keys: unknown line
    else if (ch >= " ") line += ch;
  }
  return null;
}

/** Should the guard check this input? */
export function guardApplies(mode: GuardMode, targetCount: number, multiExec: boolean): boolean {
  if (mode === "off") return false;
  if (mode === "always") return true;
  return multiExec && targetCount > 1;
}
