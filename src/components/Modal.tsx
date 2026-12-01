import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../store/useApp";

export function Modal({
  title,
  icon,
  onClose,
  children,
  footer,
  width = "max-w-xl",
  danger = false,
  dir,
}: {
  title: ReactNode;
  icon?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
  danger?: boolean;
  dir?: "rtl" | "ltr";
}) {
  const isFa = useApp((s) => (s.settings.language ?? "fa") === "fa");
  const resolvedDir = dir ?? (isFa ? "rtl" : "ltr");

  useEffect(() => {
    if (!onClose) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  const modal = (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-navy-950/75 p-4 backdrop-blur-sm">
      <div
        dir={resolvedDir}
        className={`flex max-h-[90vh] w-full ${width} flex-col overflow-hidden rounded-xl border ${
          danger ? "border-red-500/60 shadow-[0_0_40px_rgba(239,68,68,.25)]" : "border-navy-600 shadow-2xl"
        } bg-navy-900 ${resolvedDir === "rtl" ? "text-right" : "text-left"}`}
        role="dialog"
        aria-modal="true"
      >
        <div className={`flex items-center gap-2 border-b px-4 py-3 ${danger ? "border-red-500/40 bg-red-500/10" : "border-navy-700"}`}>
          {icon}
          <h2 className="flex-1 text-sm font-semibold text-slate-100">{title}</h2>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-navy-700 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block text-start">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-400 leading-relaxed">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1.5 text-start">
      <button
        type="button"
        role="switch"
        dir="ltr"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-4 w-7 shrink-0 rounded-full transition ${checked ? "bg-cyan-500" : "bg-navy-600"}`}
      >
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${checked ? "left-3.5" : "left-0.5"}`} />
      </button>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-slate-200 leading-snug">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] text-slate-400 leading-relaxed">{hint}</span>}
      </span>
    </label>
  );
}
