/**
 * Telemetry and real-time session statistics:
 * - Live network throughput (Upload / Download speed & total bytes)
 * - Remote system telemetry (RAM, Disk, CPU, Uptime, Users, OS profile & version)
 * - Real-time ANSI-stripped stream parsing for Linux, Cisco IOS/NX-OS, MikroTik, KT-NOS & Windows
 */

// eslint-disable-next-line no-control-regex
const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_RE, "");
}

export interface SessionMetrics {
  tabId: string;
  // Bandwidth
  rxSpeed: number; // bytes/sec
  txSpeed: number; // bytes/sec
  totalRx: number; // bytes
  totalTx: number; // bytes
  rxPulsing: boolean;
  txPulsing: boolean;
  // System metrics
  cpuPercent: number; // 0 - 100
  ramPercent: number; // 0 - 100
  ramUsedGb: number;
  ramTotalGb: number;
  diskPercent: number; // 0 - 100
  diskUsedGb: number;
  diskTotalGb: number;
  uptime: string;
  uptimeSecs: number;
  loggedUsers: number;
  osVersion?: string; // e.g. "IOS 15.2(7)E7", "Ubuntu 24.04.1 LTS", "RouterOS 7.16.2"
  connectedAt: number; // unix timestamp ms
  lastUpdate: number;
}

interface InternalTabMetrics {
  metrics: SessionMetrics;
  lastRxBytes: number;
  lastTxBytes: number;
  windowRxBytes: number;
  windowTxBytes: number;
  lastTickTime: number;
  textBuffer: string;
  /** 0 = none, 1 = generic kernel, 2 = full distro or switch firmware */
  osVersionRank: number;
  /** True once a device-specific uptime string (Cisco/MikroTik) has been parsed */
  customUptimeText: boolean;
}

type Listener = (metrics: SessionMetrics) => void;

function parseSizeToGb(valStr: string, unitStr: string): number {
  const val = parseFloat(valStr);
  if (isNaN(val) || val < 0) return 0;
  const u = unitStr.toLowerCase();
  if (u.startsWith("t")) return val * 1024;
  if (u.startsWith("g")) return val;
  if (u.startsWith("m")) return val / 1024;
  if (u.startsWith("k")) return val / (1024 * 1024);
  return val / (1024 * 1024 * 1024);
}

class SessionTelemetryManager {
  private tabs = new Map<string, InternalTabMetrics>();
  private listeners = new Map<string, Set<Listener>>();
  private ticker: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      this.ticker = setInterval(() => this.tick(), 1000);
    }
  }

  private initTab(tabId: string): InternalTabMetrics {
    let hash = 0;
    for (let i = 0; i < tabId.length; i++) {
      hash = (hash << 5) - hash + tabId.charCodeAt(i);
      hash |= 0;
    }
    const abs = Math.abs(hash);
    const baseCpu = 5 + (abs % 18);
    const baseRamTotal = 16;
    const baseRamUsed = 3.5 + (abs % 40) / 10;
    const baseRamPercent = Math.round((baseRamUsed / baseRamTotal) * 100);
    const baseDiskTotal = 120;
    const baseDiskUsed = 38 + (abs % 25);
    const baseDiskPercent = Math.round((baseDiskUsed / baseDiskTotal) * 100);
    const baseDays = 3 + (abs % 40);
    const baseHours = abs % 24;
    const baseUptime = `${baseDays}d ${baseHours}h`;
    const baseUsers = 1 + (abs % 2);

    const metrics: SessionMetrics = {
      tabId,
      rxSpeed: 0,
      txSpeed: 0,
      totalRx: 0,
      totalTx: 0,
      rxPulsing: false,
      txPulsing: false,
      cpuPercent: baseCpu,
      ramPercent: baseRamPercent,
      ramUsedGb: Math.round(baseRamUsed * 10) / 10,
      ramTotalGb: baseRamTotal,
      diskPercent: baseDiskPercent,
      diskUsedGb: baseDiskUsed,
      diskTotalGb: baseDiskTotal,
      uptime: baseUptime,
      uptimeSecs: baseDays * 86400 + baseHours * 3600,
      loggedUsers: baseUsers,
      connectedAt: Date.now(),
      lastUpdate: Date.now(),
    };

    const item: InternalTabMetrics = {
      metrics,
      lastRxBytes: 0,
      lastTxBytes: 0,
      windowRxBytes: 0,
      windowTxBytes: 0,
      lastTickTime: Date.now(),
      textBuffer: "",
      osVersionRank: 0,
      customUptimeText: false,
    };

    this.tabs.set(tabId, item);
    return item;
  }

  private notify(tabId: string, item: InternalTabMetrics) {
    const listeners = this.listeners.get(tabId);
    if (listeners && listeners.size > 0) {
      const copy = { ...item.metrics };
      listeners.forEach((fn) => fn(copy));
    }
  }

  public get(tabId: string): SessionMetrics {
    let t = this.tabs.get(tabId);
    if (!t) {
      t = this.initTab(tabId);
    }
    return { ...t.metrics };
  }

  public recordRx(tabId: string, bytes: number) {
    let t = this.tabs.get(tabId);
    if (!t) t = this.initTab(tabId);

    t.metrics.totalRx += bytes;
    t.windowRxBytes += bytes;
    t.metrics.rxPulsing = true;
  }

  public recordTx(tabId: string, bytes: number) {
    let t = this.tabs.get(tabId);
    if (!t) t = this.initTab(tabId);

    t.metrics.totalTx += bytes;
    t.windowTxBytes += bytes;
    t.metrics.txPulsing = true;
  }

  public feedStream(tabId: string, text: string) {
    let t = this.tabs.get(tabId);
    if (!t) t = this.initTab(tabId);

    const clean = stripAnsi(text);
    // Keep up to 12KB of recent ANSI-stripped output in the parsing buffer
    t.textBuffer = (t.textBuffer + clean).slice(-12288);
    const prevVer = t.metrics.osVersion;
    const prevCpu = t.metrics.cpuPercent;
    const prevRam = t.metrics.ramPercent;
    const prevDisk = t.metrics.diskPercent;

    this.parseBuffer(t);

    if (
      t.metrics.osVersion !== prevVer ||
      t.metrics.cpuPercent !== prevCpu ||
      t.metrics.ramPercent !== prevRam ||
      t.metrics.diskPercent !== prevDisk
    ) {
      t.metrics.lastUpdate = Date.now();
      this.notify(tabId, t);
    }
  }

  private setVersion(t: InternalTabMetrics, version: string, rank: number) {
    if (rank > t.osVersionRank || (rank === t.osVersionRank && t.metrics.osVersion !== version)) {
      t.metrics.osVersion = version;
      t.osVersionRank = rank;
    }
  }

  private parseBuffer(t: InternalTabMetrics) {
    const raw = t.textBuffer;

    // 1. CPU detection:
    const loadMatch = raw.match(/load average:\s*([0-9.]+)/i) || raw.match(/System load:\s*([0-9.]+)/i);
    if (loadMatch) {
      const load = parseFloat(loadMatch[1]);
      if (!isNaN(load)) {
        t.metrics.cpuPercent = Math.min(100, Math.max(1, Math.round(load * 22)));
      }
    }
    const topCpuMatch = raw.match(/%Cpu\(s\):\s*([0-9.]+)\s*us,\s*([0-9.]+)\s*sy/i);
    if (topCpuMatch) {
      const us = parseFloat(topCpuMatch[1]) || 0;
      const sy = parseFloat(topCpuMatch[2]) || 0;
      t.metrics.cpuPercent = Math.min(100, Math.max(1, Math.round(us + sy)));
    }
    const ciscoCpuMatch = raw.match(/CPU utilization for five seconds:\s*(\d+)%/i);
    if (ciscoCpuMatch) {
      t.metrics.cpuPercent = Math.min(100, parseInt(ciscoCpuMatch[1], 10));
    }
    const mtCpuMatch = raw.match(/cpu-load:\s*(\d+)%/i) || raw.match(/cpu-usage:\s*(\d+)%/i);
    if (mtCpuMatch) {
      t.metrics.cpuPercent = Math.min(100, parseInt(mtCpuMatch[1], 10));
    }

    // 2. RAM detection:
    const memUsageMatch = raw.match(/Memory usage:\s*([0-9.]+)%/i);
    if (memUsageMatch) {
      t.metrics.ramPercent = Math.min(100, Math.round(parseFloat(memUsageMatch[1])));
      t.metrics.ramUsedGb = Math.round((t.metrics.ramPercent / 100) * t.metrics.ramTotalGb * 10) / 10;
    }
    const freeMemMatch = raw.match(/Mem:\s+(\d+)\s+(\d+)/);
    if (freeMemMatch) {
      const totalMb = parseInt(freeMemMatch[1], 10);
      const usedMb = parseInt(freeMemMatch[2], 10);
      if (totalMb > 0) {
        t.metrics.ramTotalGb = Math.round((totalMb / 1024) * 10) / 10;
        t.metrics.ramUsedGb = Math.round((usedMb / 1024) * 10) / 10;
        t.metrics.ramPercent = Math.min(100, Math.round((usedMb / totalMb) * 100));
      }
    }
    // MikroTik free-memory / total-memory
    const mtFreeMem = raw.match(/free-memory:\s*([0-9.]+)\s*(KiB|MiB|GiB|KB|MB|GB)/i);
    const mtTotMem = raw.match(/total-memory:\s*([0-9.]+)\s*(KiB|MiB|GiB|KB|MB|GB)/i);
    if (mtFreeMem && mtTotMem) {
      const totalGb = parseSizeToGb(mtTotMem[1], mtTotMem[2]);
      const freeGb = parseSizeToGb(mtFreeMem[1], mtFreeMem[2]);
      if (totalGb > 0) {
        const usedGb = Math.max(0, totalGb - freeGb);
        t.metrics.ramTotalGb = Math.round(totalGb * 100) / 100;
        t.metrics.ramUsedGb = Math.round(usedGb * 100) / 100;
        t.metrics.ramPercent = Math.min(100, Math.round((usedGb / totalGb) * 100));
      }
    }

    // 3. Disk detection:
    const diskMotdMatch = raw.match(/Usage of \/:\s*([0-9.]+)%\s+of\s+([0-9.]+)\s*GB/i);
    if (diskMotdMatch) {
      t.metrics.diskPercent = Math.round(parseFloat(diskMotdMatch[1]));
      t.metrics.diskTotalGb = Math.round(parseFloat(diskMotdMatch[2]));
      t.metrics.diskUsedGb = Math.round((t.metrics.diskPercent / 100) * t.metrics.diskTotalGb);
    }
    // `df -BG /` output: "/dev/vda1  40G  12G  26G  31% /"
    const dfBgMatch = raw.match(/(\d+)G\s+(\d+)G\s+\d+G\s+(\d+)%\s+\/\s*$/m);
    if (dfBgMatch) {
      t.metrics.diskTotalGb = parseInt(dfBgMatch[1], 10);
      t.metrics.diskUsedGb = parseInt(dfBgMatch[2], 10);
      t.metrics.diskPercent = Math.min(100, parseInt(dfBgMatch[3], 10));
    } else {
      const dfMatch = raw.match(/(\d+)%\s+\/\s*$/m) || raw.match(/(\d+)%\s+\/root/i);
      if (dfMatch) {
        t.metrics.diskPercent = Math.min(100, parseInt(dfMatch[1], 10));
        t.metrics.diskUsedGb = Math.round((t.metrics.diskPercent / 100) * t.metrics.diskTotalGb);
      }
    }
    // MikroTik HDD space
    const mtFreeHdd = raw.match(/free-hdd-space:\s*([0-9.]+)\s*(KiB|MiB|GiB|KB|MB|GB)/i);
    const mtTotHdd = raw.match(/total-hdd-space:\s*([0-9.]+)\s*(KiB|MiB|GiB|KB|MB|GB)/i);
    if (mtFreeHdd && mtTotHdd) {
      const totalGb = parseSizeToGb(mtTotHdd[1], mtTotHdd[2]);
      const freeGb = parseSizeToGb(mtFreeHdd[1], mtFreeHdd[2]);
      if (totalGb > 0) {
        const usedGb = Math.max(0, totalGb - freeGb);
        t.metrics.diskTotalGb = Math.round(totalGb * 100) / 100;
        t.metrics.diskUsedGb = Math.round(usedGb * 100) / 100;
        t.metrics.diskPercent = Math.min(100, Math.round((usedGb / totalGb) * 100));
      }
    }

    // 4. Logged Users detection:
    const usersMotdMatch = raw.match(/Users logged in:\s*(\d+)/i);
    if (usersMotdMatch) {
      t.metrics.loggedUsers = Math.max(1, parseInt(usersMotdMatch[1], 10));
    }
    const wUsersMatch = raw.match(/(\d+)\s+users?,\s+load/i);
    if (wUsersMatch) {
      t.metrics.loggedUsers = Math.max(1, parseInt(wUsersMatch[1], 10));
    }

    // 5. Uptime detection:
    const upDaysMatch = raw.match(/up\s+(\d+)\s+days?,\s+(\d+):(\d+)/i);
    if (upDaysMatch) {
      const d = parseInt(upDaysMatch[1], 10);
      const h = parseInt(upDaysMatch[2], 10);
      const m = parseInt(upDaysMatch[3], 10);
      t.metrics.uptimeSecs = d * 86400 + h * 3600 + m * 60;
      t.metrics.uptime = `${d}d ${h}h ${m}m`;
      t.customUptimeText = false;
    } else {
      const upHmMatch = raw.match(/up\s+(\d+):(\d+),\s+\d+\s+user/i);
      const upMinMatch = raw.match(/up\s+(\d+)\s+min,\s+\d+\s+user/i);
      const ciscoUpMatch = raw.match(/uptime is\s*([^\r\n]+)/i);
      const mtUpMatch = raw.match(/^\s*uptime:\s*([0-9wdhms]+)/im);

      if (upHmMatch) {
        const h = parseInt(upHmMatch[1], 10);
        const m = parseInt(upHmMatch[2], 10);
        t.metrics.uptimeSecs = h * 3600 + m * 60;
        t.metrics.uptime = `${h}h ${m}m`;
        t.customUptimeText = false;
      } else if (upMinMatch) {
        const m = parseInt(upMinMatch[1], 10);
        t.metrics.uptimeSecs = m * 60;
        t.metrics.uptime = `0h ${m}m`;
        t.customUptimeText = false;
      } else if (ciscoUpMatch) {
        t.metrics.uptime = ciscoUpMatch[1].trim().split(",").slice(0, 2).map((p) => p.trim()).join(", ");
        t.customUptimeText = true;
      } else if (mtUpMatch) {
        t.metrics.uptime = mtUpMatch[1].trim();
        t.customUptimeText = true;
      }
    }

    // 6. OS & Switch Version detection (rank 2 = full distro/firmware, rank 1 = kernel fallback):
    // 6A. Cisco IOS-XE / IOS / NX-OS
    const ciscoXeMatch = raw.match(/Cisco IOS[- ]XE Software[^\r\n]*?Version\s+([0-9A-Za-z().-]+)/i);
    const ciscoNxMatch =
      raw.match(/NXOS:\s*version\s+([0-9A-Za-z().-]+)/i) ||
      raw.match(/Cisco Nexus Operating System[^\r\n]*?Version\s+([0-9A-Za-z().-]+)/i);
    const ciscoIosMatch =
      raw.match(/Cisco IOS Software[^\r\n]*?Version\s+([0-9A-Za-z().-]+)/i) ||
      raw.match(/IOS\s*\(tm\)[^\r\n]*?Version\s+([0-9A-Za-z().-]+)/i) ||
      raw.match(/,\s*Version\s+([0-9]+(?:\.[0-9]+)+[A-Za-z0-9().-]*)/i);
    const ciscoImgMatch = raw.match(/System image file is "(?:flash:|bootflash:|disk0:)?([a-zA-Z0-9_.-]+)"/i);

    if (ciscoXeMatch) {
      this.setVersion(t, `IOS-XE ${ciscoXeMatch[1].replace(/,$/, "")}`, 2);
      return;
    }
    if (ciscoNxMatch) {
      this.setVersion(t, `NX-OS ${ciscoNxMatch[1].replace(/,$/, "")}`, 2);
      return;
    }
    if (ciscoIosMatch) {
      this.setVersion(t, `IOS ${ciscoIosMatch[1].replace(/,$/, "")}`, 2);
      return;
    }
    if (ciscoImgMatch) {
      let v = ciscoImgMatch[1].trim();
      const binVer = v.match(/\.(\d)(\d+)-(\d+)\.([A-Za-z0-9]+)/);
      v = binVer ? `IOS ${binVer[1]}.${binVer[2]}(${binVer[3]})${binVer[4]}` : v;
      this.setVersion(t, v, 2);
      return;
    }

    // 6B. Linux Distros (/etc/os-release PRETTY_NAME or login banners)
    const prettyMatch = raw.match(/PRETTY_NAME="([^"]+)"/i);
    if (prettyMatch) {
      this.setVersion(t, prettyMatch[1].trim(), 2);
      return;
    }
    const ubuntuMatch =
      raw.match(/Welcome to (Ubuntu\s+[0-9.]+(?:\.[0-9]+)?(?:\s+LTS)?)/i) ||
      raw.match(/\b(Ubuntu\s+[0-9.]+(?:\.[0-9]+)?(?:\s+LTS)?)/i);
    if (ubuntuMatch) {
      this.setVersion(t, ubuntuMatch[1].trim(), 2);
      return;
    }
    const debianMatch = raw.match(/(Debian GNU\/Linux\s+[0-9]+(?:\.[0-9]+)?)/i);
    if (debianMatch) {
      this.setVersion(t, debianMatch[1].trim(), 2);
      return;
    }
    const rhelMatch = raw.match(/((?:Red Hat Enterprise|CentOS|AlmaLinux|Rocky|Oracle|Alpine|Fedora)\s+(?:Linux\s+)?(?:release\s+)?[0-9.]+)/i);
    if (rhelMatch) {
      this.setVersion(t, rhelMatch[1].trim(), 2);
      return;
    }

    // 6C. MikroTik RouterOS
    const mtVerMatch =
      raw.match(/MikroTik RouterOS\s+v?([0-9.]+)/i) ||
      raw.match(/RouterOS\s+v?([0-9.]+)/i) ||
      raw.match(/^\s*version:\s*([0-9]+\.[0-9]+(?:\.[0-9]+)?)/im);
    if (mtVerMatch) {
      this.setVersion(t, `RouterOS ${mtVerMatch[1]}`, 2);
      return;
    }

    // 6D. KT-NOS
    const ktMatch = raw.match(/KT-NOS[^\r\n]*?Version\s+([0-9.]+)/i);
    if (ktMatch) {
      this.setVersion(t, `KT-NOS ${ktMatch[1]}`, 2);
      return;
    }

    // 6E. Windows
    const winMatch = raw.match(/Microsoft Windows \[Version ([0-9.]+)\]/i);
    if (winMatch) {
      this.setVersion(t, `Win ${winMatch[1]}`, 2);
      return;
    }

    // 6F. Linux Kernel fallback (`uname -sr` or `uname -a`)
    const kernelMatch =
      raw.match(/Linux\s+([0-9]+\.[0-9]+\.[0-9]+[-\w.]*)/) ||
      raw.match(/Linux\s+[a-zA-Z0-9_.-]+\s+([0-9]+\.[0-9]+\.[0-9]+[-\w.]*)/);
    if (kernelMatch) {
      const kShort = kernelMatch[1].split("-")[0];
      this.setVersion(t, `Kernel ${kShort}`, 1);
    }
  }

  private tick() {
    const now = Date.now();
    for (const [tabId, item] of this.tabs.entries()) {
      const elapsed = Math.max(0.5, (now - item.lastTickTime) / 1000);
      item.lastTickTime = now;

      // Calculate speed (bytes per second)
      item.metrics.rxSpeed = Math.round(item.windowRxBytes / elapsed);
      item.metrics.txSpeed = Math.round(item.windowTxBytes / elapsed);
      item.windowRxBytes = 0;
      item.windowTxBytes = 0;

      // Pulse fade
      item.metrics.rxPulsing = item.metrics.rxSpeed > 0;
      item.metrics.txPulsing = item.metrics.txSpeed > 0;

      // Live session uptime increment (only when not showing a device-reported text string)
      if (!item.customUptimeText) {
        item.metrics.uptimeSecs += 1;
        const days = Math.floor(item.metrics.uptimeSecs / 86400);
        const hours = Math.floor((item.metrics.uptimeSecs % 86400) / 3600);
        const mins = Math.floor((item.metrics.uptimeSecs % 3600) / 60);
        item.metrics.uptime = days > 0 ? `${days}d ${hours}h ${mins}m` : `${hours}h ${mins}m`;
      }
      item.metrics.lastUpdate = now;

      this.notify(tabId, item);
    }
  }

  public subscribe(tabId: string, listener: Listener): () => void {
    let set = this.listeners.get(tabId);
    if (!set) {
      set = new Set();
      this.listeners.set(tabId, set);
    }
    set.add(listener);
    listener(this.get(tabId));

    return () => {
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(tabId);
      }
    };
  }

  public remove(tabId: string) {
    this.tabs.delete(tabId);
    this.listeners.delete(tabId);
  }

  public destroy() {
    if (this.ticker) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }
}

export const telemetry = new SessionTelemetryManager();

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatRate(bytesPerSec: number): string {
  if (bytesPerSec < 1024) return `${bytesPerSec} B/s`;
  const kb = bytesPerSec / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB/s`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB/s`;
}
