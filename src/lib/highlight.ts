// Live syntax highlighting for terminal output.
//
// The stream is split into escape sequences (passed through untouched) and plain
// text. Plain text is colorized only while the remote side has NOT set its own
// foreground color, and never on the alternate screen (vim, htop, less…), so
// full-screen apps and already-colored output are left alone. Escape sequences
// split across chunks are buffered until complete.

interface Rule {
  re: RegExp;
  sgr: string;
}

const FG_RESET = "\x1b[39;22m";

const RULES: Rule[] = [
  // Errors / bad states (bold red)
  {
    re: /\b(?:error|errors|failed|failure|fatal|critical|denied|invalid|unreachable|refused|timed? ?out|err-disabled)\b|%[A-Z0-9_]+-[0-3]-[A-Z0-9_]+\b|% ?Invalid input[^\r\n]*/gi,
    sgr: "\x1b[1;31m",
  },
  // Link down / disabled (red)
  { re: /\b(?:administratively down|down|notconnect|not connected|disabled|inactive|blocking|offline|stopped|dead|shutdown|suspended)\b/gi, sgr: "\x1b[31m" },
  // Warnings (yellow)
  { re: /\b(?:warning|warn|deprecated|degraded)\b|%[A-Z0-9_]+-4-[A-Z0-9_]+\b/gi, sgr: "\x1b[33m" },
  // Up / healthy (green)
  { re: /\b(?:up|connected|established|active|enabled|forwarding|running|online|success(?:ful)?|ok|full)\b/gi, sgr: "\x1b[32m" },
  // Interface names (blue)
  {
    re: /\b(?:(?:TenGigabit|TwentyFiveGig|FortyGig|HundredGig|Gigabit|Fast)?Ethernet|Gi|Te|Fa|Fo|Hu|Twe|Eth|Po|Port-channel|Vlan|Loopback|Lo|Tunnel|mgmt|ether|sfp(?:-sfpplus)?|bridge|bond|eth|ens|enp\d+s|wlan|ge|xe)\d+(?:\/\d+){0,3}(?:\.\d+)?\b/g,
    sgr: "\x1b[94m",
  },
  // IPv4 with optional prefix (cyan)
  { re: /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?:\/(?:3[0-2]|[12]?\d))?\b/g, sgr: "\x1b[96m" },
  // MAC addresses (magenta): aa:bb:cc:dd:ee:ff, aa-bb-..., aabb.ccdd.eeff
  { re: /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b|\b[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}\b/gi, sgr: "\x1b[35m" },
  // Cisco/MikroTik config keywords at line start (bold blue)
  {
    re: /^(?:\s*)(?:interface|router|vlan|line|hostname|ip route|ipv6 route|spanning-tree|username|snmp-server|logging|ntp|aaa|access-list|ip access-list|switchport|description|\/ip|\/interface|\/system)\b/gim,
    sgr: "\x1b[1;34m",
  },
];

interface Span {
  start: number;
  end: number;
  sgr: string;
}

function colorize(text: string): string {
  if (!text) return text;
  const spans: Span[] = [];
  for (const rule of RULES) {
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

// CSI: ESC [ params intermediates final ; OSC: ESC ] ... BEL|ST ; others: ESC + one char (or ESC ( X charset).
const ESC_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[()*+][0-9A-Za-z]|[@-Z\\-_=>78])/y;

export interface Highlighter {
  process(chunk: string): string;
  reset(): void;
}

export function createHighlighter(): Highlighter {
  let pending = "";
  let remoteFg = false; // remote set its own foreground color
  let altScreen = false;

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
    process(chunk: string): string {
      let data = pending + chunk;
      pending = "";
      let out = "";
      let text = "";
      const flush = () => {
        out += remoteFg || altScreen ? text : colorize(text);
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
        // Possibly incomplete sequence at the end of the chunk: keep it for later.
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
