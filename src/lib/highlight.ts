// Live syntax highlighting for terminal output.
//
// The stream is split into escape sequences (passed through untouched) and plain
// text. Plain text is colorized only while the remote side has NOT set its own
// foreground color, and never on the alternate screen (vim, htop, less…), so
// full-screen apps and already-colored output are left alone. Escape sequences
// split across chunks are buffered until complete.

import type { SyntaxColors } from "../types";

export const DEFAULT_SYNTAX_COLORS: SyntaxColors = {
  errors: "#ef4444",
  down: "#f87171",
  notconnect: "#f97316",
  disabled: "#94a3b8",
  warnings: "#fbbf24",
  up: "#34d399",
  interfaces: "#60a5fa",
  ipAddresses: "#22d3ee",
  macAddresses: "#c084fc",
  keywords: "#818cf8",
};

export function hexToAnsiSgr(hex: string, bold = false): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.substring(0, 2), 16) || 0;
  const g = parseInt(clean.substring(2, 4), 16) || 0;
  const b = parseInt(clean.substring(4, 6), 16) || 0;
  return `${bold ? "\x1b[1;" : "\x1b["}38;2;${r};${g};${b}m`;
}

interface Rule {
  re: RegExp;
  sgr: string;
}

const FG_RESET = "\x1b[39;22m";

export function buildRules(colors?: Partial<SyntaxColors>): Rule[] {
  const c = { ...DEFAULT_SYNTAX_COLORS, ...colors };
  return [
    // Errors / bad states (bold red by default)
    {
      re: /\b(?:error|errors|failed|failure|fatal|critical|denied|invalid|unreachable|refused|timed? ?out|err-disabled)\b|%[A-Z0-9_]+-[0-3]-[A-Z0-9_]+\b|% ?Invalid input[^\r\n]*/gi,
      sgr: c.errors === DEFAULT_SYNTAX_COLORS.errors ? "\x1b[1;31m" : hexToAnsiSgr(c.errors, true),
    },
    // Link down (red by default)
    {
      re: /\b(?:down|inactive|blocking|offline|stopped|dead|suspended)\b/gi,
      sgr: c.down === DEFAULT_SYNTAX_COLORS.down ? "\x1b[31m" : hexToAnsiSgr(c.down),
    },
    // Not connected / unplugged (orange by default)
    {
      re: /\b(?:notconnected|notconnect|not connected|not-connected|no-carrier|no carrier)\b/gi,
      sgr: hexToAnsiSgr(c.notconnect || DEFAULT_SYNTAX_COLORS.notconnect),
    },
    // Disabled / Shutdown / Administratively down (slate gray by default)
    {
      re: /\b(?:administratively down|admin down|disabled|disables|disable|shutdown)\b/gi,
      sgr: hexToAnsiSgr(c.disabled || DEFAULT_SYNTAX_COLORS.disabled),
    },
    // Warnings (yellow by default)
    {
      re: /\b(?:warning|warn|deprecated|degraded)\b|%[A-Z0-9_]+-4-[A-Z0-9_]+\b/gi,
      sgr: c.warnings === DEFAULT_SYNTAX_COLORS.warnings ? "\x1b[33m" : hexToAnsiSgr(c.warnings),
    },
    // Up / healthy (green by default)
    {
      re: /\b(?:up|connected|established|active|enabled|forwarding|running|online|success(?:ful)?|ok|full)\b/gi,
      sgr: c.up === DEFAULT_SYNTAX_COLORS.up ? "\x1b[32m" : hexToAnsiSgr(c.up),
    },
    // Interface names (blue by default)
    {
      re: /\b(?:(?:TenGigabit|TwentyFiveGig|FortyGig|HundredGig|Gigabit|Fast)?Ethernet|Gi|Te|Fa|Fo|Hu|Twe|Eth|Po|Port-channel|Vlan|Loopback|Lo|Tunnel|mgmt|ether|sfp(?:-sfpplus)?|bridge|bond|eth|ens|enp\d+s|wlan|ge|xe)\d+(?:\/\d+){0,3}(?:\.\d+)?\b/g,
      sgr: c.interfaces === DEFAULT_SYNTAX_COLORS.interfaces ? "\x1b[94m" : hexToAnsiSgr(c.interfaces),
    },
    // IPv4 with optional prefix (cyan by default)
    {
      re: /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?:\/(?:3[0-2]|[12]?\d))?\b/g,
      sgr: c.ipAddresses === DEFAULT_SYNTAX_COLORS.ipAddresses ? "\x1b[96m" : hexToAnsiSgr(c.ipAddresses),
    },
    // MAC addresses (magenta by default)
    {
      re: /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b|\b[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}\b/gi,
      sgr: c.macAddresses === DEFAULT_SYNTAX_COLORS.macAddresses ? "\x1b[35m" : hexToAnsiSgr(c.macAddresses),
    },
    // Cisco/MikroTik config keywords at line start (bold blue by default)
    {
      re: /^(?:\s*)(?:interface|router|vlan|line|hostname|ip route|ipv6 route|spanning-tree|username|snmp-server|logging|ntp|aaa|access-list|ip access-list|switchport|description|\/ip|\/interface|\/system)\b/gim,
      sgr: c.keywords === DEFAULT_SYNTAX_COLORS.keywords ? "\x1b[1;34m" : hexToAnsiSgr(c.keywords, true),
    },
  ];
}

interface Span {
  start: number;
  end: number;
  sgr: string;
}

function colorize(text: string, rules: Rule[]): string {
  if (!text) return text;
  const spans: Span[] = [];
  for (const rule of rules) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(text))) {
      if (m[0].length === 0) {
        rule.re.lastIndex++;
        continue;
      }
      const start = m.index + (m[0].length - m[0].trimStart().length);
      const end = m.index + m[0].length;
      // First rule wins on overlap.
      if (!spans.some((s) => start < s.end && end > s.start)) spans.push({ start, end, sgr: rule.sgr });
    }
  }
  if (!spans.length) return text;
  spans.sort((a, b) => a.start - b.start);
  let out = "";
  let pos = 0;
  for (const s of spans) {
    out += text.slice(pos, s.start) + s.sgr + text.slice(s.start, s.end) + FG_RESET;
    pos = s.end;
  }
  return out + text.slice(pos);
}

// Convert plain text with highlight rules into HTML with styled spans for dialog previews
export function colorToHtml(text: string, colors?: Partial<SyntaxColors>): string {
  const c = { ...DEFAULT_SYNTAX_COLORS, ...colors };
  const htmlRules: { re: RegExp; color: string; bold?: boolean }[] = [
    {
      re: /\b(?:error|errors|failed|failure|fatal|critical|denied|invalid|unreachable|refused|timed? ?out|err-disabled)\b|%[A-Z0-9_]+-[0-3]-[A-Z0-9_]+\b|% ?Invalid input[^\r\n]*/gi,
      color: c.errors,
      bold: true,
    },
    {
      re: /\b(?:down|inactive|blocking|offline|stopped|dead|suspended)\b/gi,
      color: c.down,
    },
    {
      re: /\b(?:notconnected|notconnect|not connected|not-connected|no-carrier|no carrier)\b/gi,
      color: c.notconnect || DEFAULT_SYNTAX_COLORS.notconnect,
    },
    {
      re: /\b(?:administratively down|admin down|disabled|disables|disable|shutdown)\b/gi,
      color: c.disabled || DEFAULT_SYNTAX_COLORS.disabled,
    },
    {
      re: /\b(?:warning|warn|deprecated|degraded)\b|%[A-Z0-9_]+-4-[A-Z0-9_]+\b/gi,
      color: c.warnings,
    },
    {
      re: /\b(?:up|connected|established|active|enabled|forwarding|running|online|success(?:ful)?|ok|full)\b/gi,
      color: c.up,
    },
    {
      re: /\b(?:(?:TenGigabit|TwentyFiveGig|FortyGig|HundredGig|Gigabit|Fast)?Ethernet|Gi|Te|Fa|Fo|Hu|Twe|Eth|Po|Port-channel|Vlan|Loopback|Lo|Tunnel|mgmt|ether|sfp(?:-sfpplus)?|bridge|bond|eth|ens|enp\d+s|wlan|ge|xe)\d+(?:\/\d+){0,3}(?:\.\d+)?\b/g,
      color: c.interfaces,
    },
    {
      re: /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?:\/(?:3[0-2]|[12]?\d))?\b/g,
      color: c.ipAddresses,
    },
    {
      re: /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b|\b[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}\b/gi,
      color: c.macAddresses,
    },
    {
      re: /^(?:\s*)(?:interface|router|vlan|line|hostname|ip route|ipv6 route|spanning-tree|username|snmp-server|logging|ntp|aaa|access-list|ip access-list|switchport|description|\/ip|\/interface|\/system)\b/gim,
      color: c.keywords,
      bold: true,
    },
  ];

  const spans: { start: number; end: number; color: string; bold?: boolean }[] = [];
  for (const rule of htmlRules) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(text))) {
      if (m[0].length === 0) {
        rule.re.lastIndex++;
        continue;
      }
      const start = m.index + (m[0].length - m[0].trimStart().length);
      const end = m.index + m[0].length;
      if (!spans.some((s) => start < s.end && end > s.start)) spans.push({ start, end, color: rule.color, bold: rule.bold });
    }
  }

  spans.sort((a, b) => a.start - b.start);
  let out = "";
  let pos = 0;
  for (const s of spans) {
    out += escapeHtml(text.slice(pos, s.start));
    out += `<span style="color: ${s.color}; ${s.bold ? "font-weight: bold;" : ""}">${escapeHtml(text.slice(s.start, s.end))}</span>`;
    pos = s.end;
  }
  out += escapeHtml(text.slice(pos));
  return out;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// CSI: ESC [ params intermediates final ; OSC: ESC ] ... BEL|ST ; others: ESC + one char (or ESC ( X charset).
const ESC_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()*+][0-9A-Za-z]|[@-Z\\-_=>78])/y;

export interface Highlighter {
  process(chunk: string, colors?: Partial<SyntaxColors>): string;
  reset(): void;
}

export function createHighlighter(initialColors?: Partial<SyntaxColors>): Highlighter {
  let pending = "";
  let remoteFg = false;
  let altScreen = false;
  let currentRules = buildRules(initialColors);
  let lastColors = initialColors;

  function onEscape(seq: string) {
    if (seq.startsWith("\x1b[") && seq.endsWith("m")) {
      const params = seq.slice(2, -1).split(";").filter((p) => p !== "");
      if (params.length === 0) {
        remoteFg = false;
        return;
      }
      for (let i = 0; i < params.length; i++) {
        const n = Number(params[i]);
        if (n === 0 || n === 39) remoteFg = false;
        else if ((n >= 30 && n <= 37) || (n >= 90 && n <= 97)) remoteFg = true;
        else if (n === 38) {
          remoteFg = true;
          i += params[i + 1] === "5" ? 2 : 4; // skip 38;5;n or 38;2;r;g;b
        } else if (n === 48) {
          i += params[i + 1] === "5" ? 2 : 4;
        }
      }
    } else if (/^\x1b\[\?(?:1049|1047|47)h$/.test(seq)) {
      altScreen = true;
    } else if (/^\x1b\[\?(?:1049|1047|47)l$/.test(seq)) {
      altScreen = false;
    }
  }

  return {
    reset() {
      pending = "";
      remoteFg = false;
      altScreen = false;
    },
    process(chunk: string, colors?: Partial<SyntaxColors>): string {
      if (colors && colors !== lastColors) {
        currentRules = buildRules(colors);
        lastColors = colors;
      }
      let data = pending + chunk;
      pending = "";
      let out = "";
      let text = "";
      const flush = () => {
        out += remoteFg || altScreen ? text : colorize(text, currentRules);
        text = "";
      };
      let i = 0;
      while (i < data.length) {
        const ch = data[i];
        if (ch !== "\x1b") {
          text += ch;
          i++;
          continue;
        }
        ESC_RE.lastIndex = i;
        const m = ESC_RE.exec(data);
        if (m) {
          flush();
          onEscape(m[0]);
          out += m[0];
          i += m[0].length;
          continue;
        }
        const rest = data.slice(i);
        if (rest.length < 64 && !/[\x07]/.test(rest) && !/\x1b\[[0-?]*[ -/]*[@-~]/.test(rest)) {
          flush();
          pending = rest;
          return out;
        }
        text += ch;
        i++;
      }
      flush();
      return out;
    },
  };
}
