import {
  ArrowDown,
  ArrowUp,
  Clock,
  Cpu,
  Factory,
  HardDrive,
  Layers,
  RotateCw,
  Server,
  Shield,
  Split,
  Terminal,
  Users,
  Waypoints,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../lib/i18n";
import { formatBytes, formatRate, SessionMetrics, telemetry } from "../lib/telemetry";
import { useApp } from "../store/useApp";
import type { OsProfile, Tab } from "../types";

export function SessionStatusBar({ tab }: { tab: Tab }) {
  const t = useT();
  const session = useApp((s) => s.workspace?.sessions?.find((x) => x.id === tab.sessionId));
  const detected = useApp((s) => s.detectedOs?.[tab.sessionId]);
  const [metrics, setMetrics] = useState<SessionMetrics>(() => telemetry.get(tab.id));
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const unsubscribe = telemetry.subscribe(tab.id, (m) => {
      setMetrics(m);
    });
    return () => unsubscribe();
  }, [tab.id]);

  const handleManualRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 600);
    // If it's a linux or cisco session, user can send an unobtrusive status probe or refresh
    const st = useApp.getState();
    const s = session;
    if (s?.osProfile === "linux") {
      st.sendToTerminals("\x0c", tab.id); // clean redraw or refresh
    }
  };

  const rawOs = tab.detectedOs || detected || session?.osProfile || "generic";
  const inferredOs: OsProfile | "windows" =
    rawOs !== "generic"
      ? rawOs
      : metrics.osVersion?.startsWith("IOS-XE") || metrics.osVersion?.startsWith("IOS ")
        ? "cisco_ios"
        : metrics.osVersion?.startsWith("NX-OS")
          ? "cisco_nxos"
          : metrics.osVersion?.startsWith("RouterOS")
            ? "mikrotik"
            : metrics.osVersion?.startsWith("KT-NOS")
              ? "kt_nos"
              : metrics.osVersion?.startsWith("Win ")
                ? "windows"
                : metrics.osVersion && /ubuntu|debian|centos|alma|rocky|alpine|fedora|red hat|oracle|kernel/i.test(metrics.osVersion)
                  ? "linux"
                  : "generic";
  const osInfo = getOsBadge(inferredOs, session?.deviceType);

  const cpuColor =
    metrics.cpuPercent >= 80
      ? "text-rose-400 bg-rose-500/10 border-rose-500/30"
      : metrics.cpuPercent >= 50
      ? "text-amber-400 bg-amber-500/10 border-amber-500/30"
      : "text-emerald-400 bg-emerald-500/10 border-emerald-500/30";

  const ramColor =
    metrics.ramPercent >= 85
      ? "text-rose-400 bg-rose-500/10 border-rose-500/30"
      : metrics.ramPercent >= 65
      ? "text-amber-400 bg-amber-500/10 border-amber-500/30"
      : "text-cyan-400 bg-cyan-500/10 border-cyan-500/30";

  const diskColor =
    metrics.diskPercent >= 90
      ? "text-rose-400 bg-rose-500/10 border-rose-500/30"
      : metrics.diskPercent >= 75
      ? "text-amber-400 bg-amber-500/10 border-amber-500/30"
      : "text-indigo-400 bg-indigo-500/10 border-indigo-500/30";

  return (
    <footer
      data-testid="session-status-bar"
      className="flex h-7 shrink-0 items-center justify-between border-t border-navy-800 bg-navy-950/95 px-2.5 text-[11px] font-mono text-slate-300 select-none backdrop-blur z-20 overflow-x-auto gap-3"
      dir="ltr"
    >
      {/* Left side: OS Icon, Profile, CPU, RAM, Disk */}
      <div className="flex items-center gap-3 shrink-0">
        {/* OS Icon, Name & Version Badge */}
        <div
          className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-navy-900 border border-navy-700/80 cursor-default hover:border-cyan-500/40 transition-colors"
          title={`${osInfo.name} ${metrics.osVersion ? `(${metrics.osVersion})` : ""} — ${session?.host ?? ""}:${session?.port ?? 22} (${session?.protocol ?? "ssh"})`}
        >
          {osInfo.icon}
          <span className="font-semibold text-slate-200 tracking-tight text-[10.5px]">
            {osInfo.name}
          </span>
          {metrics.osVersion && (
            <span className="rounded bg-cyan-500/15 border border-cyan-400/30 px-1.5 py-0.2 text-[9.5px] font-mono text-cyan-300 font-semibold tracking-wide">
              {metrics.osVersion}
            </span>
          )}
        </div>

        {/* CPU Usage */}
        <div
          className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded border text-[10.5px] font-medium transition-colors ${cpuColor}`}
          title={`${t("cpuUsage")}: ${metrics.cpuPercent}%`}
        >
          <Cpu size={12} className="shrink-0" />
          <span>{t("cpuUsage")}</span>
          <span className="font-bold">{metrics.cpuPercent}%</span>
          {/* Mini progress bar */}
          <div className="h-1.5 w-6 rounded-full bg-slate-700/60 overflow-hidden inline-flex">
            <div
              className={`h-full transition-all duration-500 ${
                metrics.cpuPercent >= 80 ? "bg-rose-400" : metrics.cpuPercent >= 50 ? "bg-amber-400" : "bg-emerald-400"
              }`}
              style={{ width: `${metrics.cpuPercent}%` }}
            />
          </div>
        </div>

        {/* RAM Status */}
        <div
          className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded border text-[10.5px] font-medium transition-colors cursor-default ${ramColor}`}
          title={`${t("ramUsage")}: ${metrics.ramUsedGb} GB / ${metrics.ramTotalGb} GB (${metrics.ramPercent}%)`}
        >
          <Layers size={12} className="shrink-0" />
          <span>{t("ramUsage")}</span>
          <span className="font-bold">{metrics.ramPercent}%</span>
          {/* Mini progress bar */}
          <div className="h-1.5 w-6 rounded-full bg-slate-700/60 overflow-hidden inline-flex">
            <div
              className={`h-full transition-all duration-500 ${
                metrics.ramPercent >= 85 ? "bg-rose-400" : metrics.ramPercent >= 65 ? "bg-amber-400" : "bg-cyan-400"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, metrics.ramPercent))}%` }}
            />
          </div>
          <span className="text-[9.5px] opacity-75 hidden sm:inline">
            ({metrics.ramUsedGb}/{metrics.ramTotalGb}G)
          </span>
        </div>

        {/* Hard Disk Status */}
        <div
          className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded border text-[10.5px] font-medium transition-colors cursor-default ${diskColor}`}
          title={`${t("diskUsage")}: ${metrics.diskUsedGb} GB / ${metrics.diskTotalGb} GB (${metrics.diskPercent}%)`}
        >
          <HardDrive size={12} className="shrink-0" />
          <span>{t("diskUsage")}</span>
          <span className="font-bold">{metrics.diskPercent}%</span>
          {/* Mini progress bar */}
          <div className="h-1.5 w-6 rounded-full bg-slate-700/60 overflow-hidden inline-flex">
            <div
              className={`h-full transition-all duration-500 ${
                metrics.diskPercent >= 90 ? "bg-rose-400" : metrics.diskPercent >= 75 ? "bg-amber-400" : "bg-indigo-400"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, metrics.diskPercent))}%` }}
            />
          </div>
          <span className="text-[9.5px] opacity-75 hidden md:inline">
            ({metrics.diskUsedGb}/{metrics.diskTotalGb}G)
          </span>
        </div>
      </div>

      {/* Right side: Uptime, Logged Users, Live Download, Live Upload, Refresh */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Uptime */}
        <div
          className="flex items-center gap-1.5 text-slate-300 hover:text-slate-100 transition-colors cursor-default"
          title={`${t("uptime")}: ${metrics.uptime}`}
        >
          <Clock size={12} className="text-sky-400 shrink-0" />
          <span className="text-slate-400 hidden lg:inline">{t("uptime")}:</span>
          <span className="text-slate-200">{metrics.uptime}</span>
        </div>

        {/* Logged Users */}
        <div
          className="flex items-center gap-1.5 text-slate-300 hover:text-slate-100 transition-colors cursor-default"
          title={`${t("loggedUsers")}: ${metrics.loggedUsers}`}
        >
          <Users size={12} className="text-indigo-400 shrink-0" />
          <span className="text-slate-400 hidden lg:inline">{t("loggedUsers")}:</span>
          <span className="text-slate-200">{metrics.loggedUsers}</span>
        </div>

        {/* Live Traffic: Download & Upload */}
        <div
          className="flex items-center gap-2 rounded bg-navy-900/90 px-2 py-0.5 border border-navy-700/80 cursor-default"
          title={`Bandwidth Throughput\nTotal Rx (Downloaded): ${formatBytes(metrics.totalRx)}\nTotal Tx (Uploaded): ${formatBytes(metrics.totalTx)}`}
        >
          {/* Download Speed */}
          <div className="flex items-center gap-1">
            <ArrowDown
              size={12}
              className={`transition-colors ${
                metrics.rxPulsing
                  ? "text-emerald-400 animate-pulse font-bold"
                  : "text-emerald-500/70"
              }`}
            />
            <span className="text-[10px] text-slate-400 hidden xl:inline">{t("liveDownload")}:</span>
            <span
              className={`font-semibold ${
                metrics.rxSpeed > 0 ? "text-emerald-300" : "text-slate-400"
              }`}
            >
              {formatRate(metrics.rxSpeed)}
            </span>
          </div>

          <span className="h-3 w-px bg-navy-700" />

          {/* Upload Speed */}
          <div className="flex items-center gap-1">
            <ArrowUp
              size={12}
              className={`transition-colors ${
                metrics.txPulsing
                  ? "text-cyan-400 animate-pulse font-bold"
                  : "text-cyan-500/70"
              }`}
            />
            <span className="text-[10px] text-slate-400 hidden xl:inline">{t("liveUpload")}:</span>
            <span
              className={`font-semibold ${
                metrics.txSpeed > 0 ? "text-cyan-300" : "text-slate-400"
              }`}
            >
              {formatRate(metrics.txSpeed)}
            </span>
          </div>
        </div>

        {/* Manual Refresh / Quick Sync */}
        <button
          type="button"
          onClick={handleManualRefresh}
          className="icon-btn h-5 w-5 hover:text-cyan-300"
          title="Refresh metrics"
        >
          <RotateCw size={11} className={refreshing ? "animate-spin text-cyan-300" : ""} />
        </button>
      </div>
    </footer>
  );
}

/** OS Icon and friendly label */
function getOsBadge(os: OsProfile | "windows", deviceType?: string) {
  switch (os) {
    case "windows":
      return {
        name: "Windows",
        icon: (
          <svg className="h-3.5 w-3.5 text-cyan-400 shrink-0" viewBox="0 0 24 24" fill="currentColor">
            <path d="M3 5.557L10.373 4.5v6.527H3V5.557zm0 12.886l7.373 1.057v-6.527H3v5.47zm8.397 1.203L21 21.3V11.027h-9.603v8.619zm0-15.292v8.673H21V2.7l-9.603 1.654z" />
          </svg>
        ),
      };
    case "linux":
      return {
        name: "Linux",
        icon: (
          <svg className="h-3.5 w-3.5 text-amber-300 shrink-0" viewBox="0 0 24 24" fill="currentColor">
            {/* Tux penguin silhouette */}
            <path d="M12 2C9.5 2 7.5 3.8 7.5 6.2c0 .8.2 1.6.6 2.3C7.2 9.4 6.5 10.8 6.5 12.5c0 2.2 1.2 4.1 3 5 .3 1.2 1.1 2.5 2.5 2.5s2.2-1.3 2.5-2.5c1.8-.9 3-2.8 3-5 0-1.7-.7-3.1-1.6-4 .4-.7.6-1.5.6-2.3C16.5 3.8 14.5 2 12 2zm-1.8 4.2c.4 0 .7.3.7.7s-.3.7-.7.7-.7-.3-.7-.7.3-.7.7-.7zm3.6 0c.4 0 .7.3.7.7s-.3.7-.7.7-.7-.3-.7-.7.3-.7.7-.7zM12 9c.7 0 1.5.3 2 .8-.5.5-1.2.7-2 .7s-1.5-.2-2-.7c.5-.5 1.3-.8 2-.8z" />
          </svg>
        ),
      };
    case "cisco_ios":
      return {
        name: "Cisco IOS",
        icon: <Waypoints size={13} className="text-sky-300 shrink-0" />,
      };
    case "cisco_nxos":
      return {
        name: "Cisco NX-OS",
        icon: <Split size={13} className="text-violet-300 shrink-0" />,
      };
    case "mikrotik":
      return {
        name: "MikroTik",
        icon: <Shield size={13} className="text-orange-400 shrink-0" />,
      };
    case "kt_nos":
      return {
        name: "KT-NOS",
        icon: <Factory size={13} className="text-amber-400 shrink-0" />,
      };
    default:
      if (deviceType === "core" || deviceType === "distribution" || deviceType === "access") {
        return {
          name: "Cisco IOS",
          icon: <Waypoints size={13} className="text-sky-300 shrink-0" />,
        };
      }
      if (deviceType === "industrial") {
        return {
          name: "KT-NOS",
          icon: <Factory size={13} className="text-amber-400 shrink-0" />,
        };
      }
      if (deviceType === "mikrotik") {
        return {
          name: "MikroTik",
          icon: <Shield size={13} className="text-orange-400 shrink-0" />,
        };
      }
      if (deviceType === "linux_server") {
        return {
          name: "Linux",
          icon: <Server size={13} className="text-emerald-400 shrink-0" />,
        };
      }
      return {
        name: "Terminal",
        icon: <Terminal size={13} className="text-slate-400 shrink-0" />,
      };
  }
}
