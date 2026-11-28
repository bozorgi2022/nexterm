import { CheckCircle2, Download, Loader2, OctagonAlert, Play, Search, TerminalSquare, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { dangerOf } from "../../lib/guard";
import { api, errorMessage } from "../../lib/ipc";
import { useT } from "../../lib/i18n";
import { useApp } from "../../store/useApp";
import { OS_LABELS, type BulkEvent, type Session } from "../../types";
import { DeviceIcon } from "../DeviceIcon";
import { Modal } from "../Modal";

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function BulkRunDialog({ sessionIds }: { sessionIds: string[] }) {
  const t = useT();
  const sessions = useApp((s) => s.workspace.sessions);
  const macros = useApp((s) => s.workspace.macros);
  const guardMode = useApp((s) => s.settings.dangerGuard);
  const st = useApp.getState;
  const targets = useMemo(() => sessionIds.map((id) => sessions.find((s) => s.id === id)).filter((s): s is Session => !!s), [sessionIds, sessions]);
  const [commands, setCommands] = useState("");
  const [timeout, setTimeoutSecs] = useState(60);
  const [rows, setRows] = useState<Record<string, BulkEvent>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [ack, setAck] = useState(false);
  const [err, setErr] = useState("");

  const cmdList = commands.split("\n").map((c) => c.trim()).filter(Boolean);
  const dangerous = cmdList.map((c) => [c, dangerOf(c)] as const).filter(([, d]) => d);
  const needsAck = guardMode !== "off" && dangerous.length > 0;
  const running = Object.values(rows).some((r) => r.status === "running");
  const done = Object.values(rows).filter((r) => r.status !== "running").length;
  const failed = Object.values(rows).filter((r) => r.status === "error").length;

  const run = async () => {
    setErr("");
    if (!cmdList.length) return setErr("Enter at least one command (one per line).");
    if (needsAck && !ack) return setErr("Confirm the dangerous command(s) first.");
    setRows(Object.fromEntries(targets.map((s) => [s.id, { sessionId: s.id, status: "running", results: [], warnings: [], error: null, durationMs: 0, meta: null } as BulkEvent])));
    try {
      await api.bulkRun(sessionIds, cmdList, timeout, (ev) => setRows((r) => ({ ...r, [ev.sessionId]: ev })));
    } catch (e) {
      setErr(errorMessage(e));
    }
  };

  const outputText = (ev?: BulkEvent) => (ev ? ev.results.map((r) => r.output).join("\n") : "");
  const matches = (id: string) => !filter || outputText(rows[id]).toLowerCase().includes(filter.toLowerCase());

  const exportCsv = async () => {
    const lines = [["device", "host", "status", "command", "output"].join(",")];
    for (const s of targets) {
      const ev = rows[s.id];
      if (!ev) continue;
      if (!ev.results.length) lines.push([s.name, s.host, ev.status, "", ev.error ?? ""].map(csvCell).join(","));
      for (const r of ev.results) lines.push([s.name, s.host, ev.status, r.command, r.output].map(csvCell).join(","));
    }
    const path = await api.pickSaveFile("Export results", `bulk-run-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`, [{ name: "CSV", extensions: ["csv"] }]);
    if (!path) return;
    try {
      await api.saveTextFile(path, "﻿" + lines.join("\r\n"));
      st().toast("success", `Results exported to ${path}`);
    } catch (e) {
      st().toast("error", errorMessage(e));
    }
  };

  const sel = selected ? rows[selected] : undefined;
  const selSession = targets.find((s) => s.id === selected);

  return (
    <Modal title={`${t("bulkRunTitle")} — ${targets.length} ${t("selected")}`} icon={<TerminalSquare size={16} className="text-cyan-300" />} onClose={() => st().closeDialog("bulkRun")} width="max-w-6xl">
      <div className="flex h-[70vh] min-h-[460px] flex-col gap-3">
        <div className="flex gap-3">
          <div className="flex-1">
            <textarea
              className="input h-24 font-mono text-[12.5px]"
              placeholder={"show version | include uptime\nshow interfaces status | include connected"}
              value={commands}
              onChange={(e) => (setCommands(e.target.value), setAck(false))}
              spellCheck={false}
              autoFocus
            />
            {needsAck && (
              <label className="mt-1 flex items-start gap-2 rounded-md border border-red-500/50 bg-red-500/10 px-2 py-1.5 text-[12px] text-red-200">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5" />
                <span>
                  <OctagonAlert size={12} className="mr-1 inline" />
                  {dangerous.map(([c, d]) => `${c} — ${d}`).join("; ")}. I understand this runs on {targets.length} devices.
                </span>
              </label>
            )}
          </div>
          <div className="flex w-56 shrink-0 flex-col gap-2">
            <select
              className="input"
              value=""
              onChange={(e) => {
                const m = macros.find((x) => x.id === e.target.value);
                if (m) setCommands((c) => (c.trim() ? `${c.trimEnd()}\n${m.command}` : m.command));
              }}
            >
              <option value="">+ Insert macro…</option>
              {macros.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.osProfile ? `${OS_LABELS[m.osProfile]} · ` : ""}
                  {m.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-[12px] text-slate-400">
              Timeout / command
              <input className="input w-16 py-1" type="number" min={5} max={900} value={timeout} onChange={(e) => setTimeoutSecs(Number(e.target.value))} />s
            </label>
            <button className="btn-primary justify-center py-2" disabled={running || !targets.length} onClick={run}>
              {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} {running ? `Running… ${done}/${targets.length}` : "Run on all"}
            </button>
            {err && <span className="text-[12px] text-red-300">{err}</span>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input className="input pl-8" placeholder="Find in outputs (e.g. a MAC or IP) — non-matching devices are dimmed" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          <span className="text-[12px] text-slate-500">
            {done}/{targets.length} done{failed ? ` · ${failed} failed` : ""}
          </span>
          <button className="btn" disabled={!done} onClick={exportCsv}>
            <Download size={13} /> CSV
          </button>
        </div>

        <div className="flex min-h-0 flex-1 gap-3">
          <div className="w-[46%] overflow-y-auto rounded-md border border-navy-700">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-navy-850 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-1.5">Device</th>
                  <th>Status</th>
                  <th className="pr-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody>
                {targets.map((s) => {
                  const ev = rows[s.id];
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelected(s.id)}
                      className={`cursor-pointer border-t border-navy-800 ${selected === s.id ? "bg-cyan-500/15" : "hover:bg-navy-800"} ${matches(s.id) ? "" : "opacity-30"}`}
                    >
                      <td className="px-2 py-1.5">
                        <span className="flex items-center gap-2">
                          <DeviceIcon type={s.deviceType} size={13} />
                          <span className="truncate text-slate-200">{s.name}</span>
                          <span className="font-mono text-[11px] text-slate-500">{s.host}</span>
                        </span>
                      </td>
                      <td>
                        {!ev ? (
                          <span className="text-slate-600">—</span>
                        ) : ev.status === "running" ? (
                          <span className="flex items-center gap-1 text-amber-300">
                            <Loader2 size={12} className="animate-spin" /> running
                          </span>
                        ) : ev.status === "error" ? (
                          <span className="flex items-center gap-1 text-red-300" title={ev.error ?? ""}>
                            <XCircle size={12} /> {ev.error?.slice(0, 40)}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-emerald-300">
                            <CheckCircle2 size={12} /> ok{ev.warnings.length ? " ⚠" : ""}
                          </span>
                        )}
                      </td>
                      <td className="pr-2 text-right font-mono text-[11px] text-slate-500">{ev?.durationMs ? `${(ev.durationMs / 1000).toFixed(1)}s` : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="min-w-0 flex-1 overflow-y-auto rounded-md border border-navy-700 bg-navy-950 p-3 font-mono text-[12px]">
            {!sel ? (
              <div className="flex h-full items-center justify-center font-sans text-slate-600">Select a device to see its output</div>
            ) : (
              <>
                <div className="mb-2 font-sans text-[12px] text-slate-400">
                  {selSession?.name} · {selSession?.host}
                </div>
                {sel.error && <div className="mb-2 rounded bg-red-500/10 px-2 py-1 text-red-300">{sel.error}</div>}
                {sel.warnings.map((w, i) => (
                  <div key={i} className="mb-2 rounded bg-amber-500/10 px-2 py-1 text-amber-200">
                    ⚠ {w}
                  </div>
                ))}
                {sel.results.map((r, i) => (
                  <div key={i} className="mb-3">
                    <div className="text-cyan-300"># {r.command}</div>
                    <pre className="whitespace-pre-wrap break-words text-slate-200">{r.output || "(no output)"}</pre>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
