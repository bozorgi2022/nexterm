import { Columns2, Copy, Grid2x2, Minus, Rows2, Square, X } from "lucide-react";
import { useT, type Key } from "../lib/i18n";
import { useWindowControls } from "../hooks/useWindowControls";
import { useApp } from "../store/useApp";
import type { Layout } from "../types";

export const SPLIT_LAYOUTS: { id: Layout; Icon: typeof Square; label: Key }[] = [
  { id: "single", Icon: Square, label: "layoutSingle" },
  { id: "vsplit", Icon: Columns2, label: "layoutV" },
  { id: "hsplit", Icon: Rows2, label: "layoutH" },
  { id: "grid", Icon: Grid2x2, label: "layoutGrid" },
];

export function SplitControls({ compact = false }: { compact?: boolean }) {
  const layout = useApp((s) => s.layout);
  const t = useT();
  const st = useApp.getState;

  return (
    <div className={`flex items-center gap-0.5 rounded-lg border border-navy-700 bg-navy-900/90 p-0.5 ${compact ? "scale-95" : ""}`}>
      {SPLIT_LAYOUTS.map(({ id, Icon, label }) => (
        <button
          key={id}
          data-layout={id}
          className={`icon-btn ${compact ? "h-6 w-6" : ""} ${layout === id ? "icon-btn-active" : ""}`}
          title={t(label)}
          onClick={() => st().setLayout(id)}
        >
          <Icon size={compact ? 12 : 14} />
        </button>
      ))}
    </div>
  );
}

export function WindowControlButtons({ variant = "default" }: { variant?: "default" | "compact" | "floating" }) {
  const { isMaximized, handleToggleMaximize, minimizeWindow, closeWindow } = useWindowControls();
  const px = variant === "compact" ? "px-2.5" : variant === "floating" ? "px-2.5 rounded-lg h-7" : "px-3.5 h-full";

  return (
    <div className={`flex items-center ${variant === "floating" ? "gap-1" : "h-full"}`}>
      <button
        type="button"
        onClick={() => void minimizeWindow()}
        className={`flex items-center justify-center ${px} text-slate-400 hover:bg-navy-800 hover:text-slate-100 active:bg-navy-700 transition-colors`}
        title="Minimize"
      >
        <Minus size={13} />
      </button>
      <button
        type="button"
        onClick={handleToggleMaximize}
        className={`flex items-center justify-center ${px} text-slate-400 hover:bg-navy-800 hover:text-slate-100 active:bg-navy-700 transition-colors`}
        title={isMaximized ? "Restore" : "Maximize"}
      >
        {isMaximized ? <Copy size={11} className="rotate-90" /> : <Square size={11} />}
      </button>
      <button
        type="button"
        onClick={() => void closeWindow()}
        className={`flex items-center justify-center ${variant === "compact" ? "px-3" : variant === "floating" ? "px-2.5 rounded-lg h-7" : "px-4 h-full"} text-slate-400 hover:bg-red-600 hover:text-white active:bg-red-700 transition-colors`}
        title="Close"
      >
        <X size={14} />
      </button>
    </div>
  );
}
