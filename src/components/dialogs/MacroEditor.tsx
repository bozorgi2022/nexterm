import { Plus, RotateCcw, Trash2, Zap } from "lucide-react";
import { useState } from "react";
import { useT } from "../../lib/i18n";
import { mergeMissingDefaultMacros } from "../../lib/macros";
import { uid, useApp } from "../../store/useApp";
import { OS_LABELS, type Macro, type OsProfile } from "../../types";
import { Modal, Toggle } from "../Modal";

export function MacroEditor() {
  const workspace = useApp((s) => s.workspace);
  const st = useApp.getState;
  const t = useT();
  const [os, setOs] = useState<OsProfile | "all">("linux");
  const [macros, setMacros] = useState<Macro[]>(() => structuredClone(workspace.macros));
  const shown = macros.filter((m) => (os === "all" ? m.osProfile === null : m.osProfile === os)).sort((a, b) => a.order - b.order);

  const update = (id: string, patch: Partial<Macro>) => setMacros((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const add = () =>
    setMacros((ms) => [
      ...ms,
      { id: uid(), name: "new", command: "", osProfile: os === "all" ? null : os, sendEnter: true, order: Math.max(0, ...ms.map((m) => m.order)) + 1 },
    ]);
  const restoreDefaults = () => {
    setMacros((ms) => mergeMissingDefaultMacros(ms));
  };
  const save = async () => {
    await st().saveWorkspace({ ...st().workspace, macros: macros.filter((m) => m.name.trim() && m.command.trim()) });
    st().closeDialog("macros");
  };

  return (
    <Modal
      title={t("macroTitle")}
      icon={<Zap size={16} className="text-cyan-300" />}
      onClose={() => st().closeDialog("macros")}
      width="max-w-3xl"
      footer={
        <div className="flex w-full items-center justify-between">
          <button
            type="button"
            className="btn py-1.5 px-3 text-xs flex items-center gap-1.5 text-slate-300 hover:text-white"
            onClick={restoreDefaults}
            title={t("restoreDefaultMacros")}
          >
            <RotateCcw size={13} />
            <span>{t("restoreDefaultMacros")}</span>
          </button>
          <div className="flex items-center gap-2">
            <button className="btn" onClick={() => st().closeDialog("macros")}>
              {t("cancel")}
            </button>
            <button className="btn-primary" onClick={save}>
              {t("saveMacros")}
            </button>
          </div>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap gap-1">
        {(["all", ...Object.keys(OS_LABELS)] as (OsProfile | "all")[]).map((k) => (
          <button key={k} className={`chip ${os === k ? "chip-active" : ""}`} onClick={() => setOs(k)}>
            {k === "all" ? t("allDevices") : OS_LABELS[k]} ({macros.filter((m) => (k === "all" ? m.osProfile === null : m.osProfile === k)).length})
          </button>
        ))}
      </div>
      <p className="mb-3 text-[11px] text-slate-500">{t("macroHelp")}</p>
      <div className="space-y-2">
        {shown.map((m) => (
          <div key={m.id} className="flex items-start gap-2 rounded-md border border-navy-700 bg-navy-950/40 p-2">
            <input className="input w-36" value={m.name} onChange={(e) => update(m.id, { name: e.target.value })} placeholder="Label" />
            <textarea
              className="input min-h-[34px] flex-1 font-mono text-[12px]"
              rows={Math.min(6, m.command.split("\n").length)}
              value={m.command}
              onChange={(e) => update(m.id, { command: e.target.value })}
              placeholder="show ip interface brief"
              spellCheck={false}
            />
            <div className="w-28">
              <Toggle checked={m.sendEnter} onChange={(v) => update(m.id, { sendEnter: v })} label="Enter" />
            </div>
            <button className="icon-btn hover:text-red-300" onClick={() => setMacros((ms) => ms.filter((x) => x.id !== m.id))}>
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>
      <button className="btn mt-3" onClick={add}>
        <Plus size={13} /> {t("addMacro")}
      </button>
    </Modal>
  );
}
