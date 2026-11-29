import { Factory, Split, Terminal, Waypoints } from "lucide-react";
import type { OsProfile } from "../types";

export type DetectedOs = OsProfile | "windows";

export interface OsIconProps {
  os?: DetectedOs | null;
  size?: number;
  className?: string;
}

export function OsIcon({ os = "generic", size = 14, className = "" }: OsIconProps) {
  const s = size;

  switch (os) {
    case "linux":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${className}`}
          title="Linux OS"
        >
          {/* Linux Tux Penguin SVG */}
          <svg
            width={s}
            height={s}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            className="text-amber-400 drop-shadow-[0_0_3px_rgba(251,191,36,0.5)]"
          >
            <path
              d="M12 2C9.5 2 7.5 3.8 7.5 6.2c0 .8.2 1.6.6 2.3C7.2 9.4 6.5 10.8 6.5 12.5c0 2.2 1.2 4.1 3 5 .3 1.2 1.1 2.5 2.5 2.5s2.2-1.3 2.5-2.5c1.8-.9 3-2.8 3-5 0-1.7-.7-3.1-1.6-4 .4-.7.6-1.5.6-2.3C16.5 3.8 14.5 2 12 2z"
              fill="currentColor"
              fillOpacity="0.85"
            />
            <circle cx="10" cy="6" r="1" fill="#111827" />
            <circle cx="14" cy="6" r="1" fill="#111827" />
            <ellipse cx="12" cy="8" rx="2" ry="1.2" fill="#f59e0b" />
            <ellipse cx="12" cy="14" rx="2.5" ry="3.5" fill="#f8fafc" />
            <ellipse cx="9.5" cy="20.5" rx="2" ry="1" fill="#f59e0b" />
            <ellipse cx="14.5" cy="20.5" rx="2" ry="1" fill="#f59e0b" />
          </svg>
        </span>
      );

    case "cisco_ios":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${className}`}
          title="Cisco IOS"
        >
          <Waypoints size={s} className="text-sky-400 drop-shadow-[0_0_3px_rgba(56,189,248,0.5)]" strokeWidth={2} />
        </span>
      );

    case "cisco_nxos":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${className}`}
          title="Cisco NX-OS (Nexus)"
        >
          <Split size={s} className="text-violet-400 drop-shadow-[0_0_3px_rgba(167,139,250,0.5)]" strokeWidth={2} />
        </span>
      );

    case "mikrotik":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${className}`}
          title="MikroTik RouterOS"
        >
          <svg
            width={s}
            height={s}
            viewBox="0 0 24 24"
            fill="none"
            className="text-orange-400 drop-shadow-[0_0_3px_rgba(251,146,60,0.5)]"
          >
            <path
              d="M12 2L3 7v6c0 5.5 3.8 10.7 9 12 5.2-1.3 9-6.5 9-12V7l-9-5z"
              stroke="currentColor"
              strokeWidth="2"
              fill="currentColor"
              fillOpacity="0.2"
            />
            <path d="M8 11h8M8 14h8M10 8h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </span>
      );

    case "kt_nos":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${className}`}
          title="SAE KT-NOS Industrial"
        >
          <Factory size={s} className="text-amber-400 drop-shadow-[0_0_3px_rgba(245,158,11,0.5)]" strokeWidth={2} />
        </span>
      );

    case "windows":
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${className}`}
          title="Microsoft Windows"
        >
          <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" className="text-cyan-400">
            <path d="M3 5.557L10.373 4.5v6.527H3V5.557zm0 12.886l7.373 1.057v-6.527H3v5.47zm8.397 1.203L21 21.3V11.027h-9.603v8.619zm0-15.292v8.673H21V2.7l-9.603 1.654z" />
          </svg>
        </span>
      );

    default:
      return (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${className}`}
          title="Terminal / OS"
        >
          <Terminal size={s} className="text-emerald-400" strokeWidth={1.8} />
        </span>
      );
  }
}
