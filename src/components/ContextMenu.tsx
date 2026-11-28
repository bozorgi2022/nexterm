import { useEffect, useRef, type ReactNode } from "react";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: (MenuItem | "sep")[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const left = Math.min(x, window.innerWidth - 220);
  const top = Math.min(y, window.innerHeight - items.length * 30 - 16);
  return (
    <div ref={ref} style={{ left, top }} className="fixed z-[60] min-w-[200px] rounded-lg border border-navy-600 bg-navy-850 py-1 shadow-2xl">
      {items.map((it, i) =>
        it === "sep" ? (
          <div key={i} className="my-1 border-t border-navy-700" />
        ) : (
          <button
            key={i}
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onClick();
            }}
            className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] transition disabled:opacity-40 ${
              it.danger ? "text-red-300 hover:bg-red-500/15" : "text-slate-200 hover:bg-navy-700"
            }`}
          >
            <span className="w-4 text-slate-400">{it.icon}</span>
            <span className="flex-1">{it.label}</span>
            {it.hint && <span className="text-[11px] text-slate-500">{it.hint}</span>}
          </button>
        ),
      )}
    </div>
  );
}
