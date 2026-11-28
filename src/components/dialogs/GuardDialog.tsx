import { OctagonAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { useApp } from "../../store/useApp";
import { Modal } from "../Modal";

/** Confirmation for a command held back by the dangerous-command guard. */
export function GuardDialog() {
  const guard = useApp((s) => s.guard);
  const tabs = useApp((s) => s.tabs);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const st = useApp.getState;
  useEffect(() => {
    if (guard) setTimeout(() => cancelRef.current?.focus(), 0);
  }, [guard]);
  if (!guard) return null;
  const names = guard.targets.map((id) => tabs.find((t) => t.id === id)?.title ?? "?");
  const many = names.length > 1;

  return (
    <Modal
      danger
      title="Dangerous command held back"
      icon={<OctagonAlert size={18} className="text-red-400" />}
      onClose={() => st().cancelGuard()}
      width="max-w-lg"
      footer={
        <>
          <button ref={cancelRef} className="btn" onClick={() => st().cancelGuard()}>
            Cancel (clear line)
          </button>
          <button className="btn-danger" onClick={() => st().confirmGuard()}>
            Run on {names.length} {many ? "devices" : "device"}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-[13px]">
        <p className="text-red-200">{guard.label}. Enter was not sent yet.</p>
        <pre className="overflow-x-auto rounded-md border border-red-500/40 bg-navy-950 px-3 py-2 font-mono text-[13px] text-red-100">{guard.line}</pre>
        <div>
          <div className="label">{many ? `Will run on ${names.length} terminals (MultiExec)` : "Target"}</div>
          <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
            {names.map((n, i) => (
              <span key={i} className="rounded border border-navy-600 bg-navy-800 px-2 py-0.5 text-[12px] text-slate-200">
                {n}
              </span>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-slate-500">Cancel sends Ctrl+U to erase the typed command. Change this behavior in Settings → Dangerous-command guard.</p>
      </div>
    </Modal>
  );
}
