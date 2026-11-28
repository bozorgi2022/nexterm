import { CheckCircle2, Info, XCircle } from "lucide-react";
import { useApp } from "../store/useApp";

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-96 flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={`pointer-events-auto flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px] shadow-xl backdrop-blur ${
            t.kind === "error"
              ? "border-red-500/50 bg-red-950/80 text-red-100"
              : t.kind === "success"
                ? "border-emerald-500/40 bg-emerald-950/80 text-emerald-100"
                : "border-navy-600 bg-navy-850/95 text-slate-200"
          }`}
        >
          {t.kind === "error" ? <XCircle size={15} /> : t.kind === "success" ? <CheckCircle2 size={15} /> : <Info size={15} />}
          <span className="flex-1 break-words">{t.text}</span>
        </div>
      ))}
    </div>
  );
}
