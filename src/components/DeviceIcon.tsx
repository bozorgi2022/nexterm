import { Factory, HardDrive, Network, Router, Server, Shield, Split, TerminalSquare, Waypoints } from "lucide-react";
import type { DeviceType } from "../types";

const MAP: Record<DeviceType, { Icon: typeof Server; color: string }> = {
  linux_server: { Icon: Server, color: "text-emerald-300" },
  core: { Icon: Waypoints, color: "text-fuchsia-300" },
  distribution: { Icon: Split, color: "text-violet-300" },
  access: { Icon: Network, color: "text-sky-300" },
  industrial: { Icon: Factory, color: "text-amber-300" },
  router_firewall: { Icon: Shield, color: "text-rose-300" },
  mikrotik: { Icon: Router, color: "text-orange-300" },
  other: { Icon: HardDrive, color: "text-slate-300" },
};

export function DeviceIcon({ type, size = 15, telnet = false }: { type: DeviceType; size?: number; telnet?: boolean }) {
  const { Icon, color } = MAP[type] ?? MAP.other;
  return (
    <span className="relative inline-flex shrink-0">
      <Icon size={size} className={color} strokeWidth={1.8} />
      {telnet && <TerminalSquare size={8} className="absolute -bottom-1 -right-1 rounded-sm bg-navy-900 text-amber-400" />}
    </span>
  );
}

export type DotState = "connected" | "connecting" | "error" | "online" | "offline" | "unknown";

export function StatusDot({ state, title }: { state: DotState; title?: string }) {
  const cls: Record<DotState, string> = {
    connected: "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,.9)]",
    connecting: "bg-amber-400 animate-pulse",
    error: "bg-red-500",
    online: "bg-emerald-600/80",
    offline: "bg-red-500/70",
    unknown: "bg-slate-600",
  };
  return <span title={title} className={`inline-block h-2 w-2 shrink-0 rounded-full ${cls[state]}`} />;
}
