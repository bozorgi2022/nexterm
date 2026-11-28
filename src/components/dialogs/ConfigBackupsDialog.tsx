import {
  Archive,
  ArrowRightLeft,
  Copy,
  Download,
  FileCode,
  FileJson,
  FileSpreadsheet,
  FileText,
  GitCompare,
  HardDrive,
  Loader2,
  Lock,
  Play,
  Search,
  Shield,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../../lib/ipc";
import { useT } from "../../lib/i18n";
import { useApp } from "../../store/useApp";
import type { BulkEvent, ConfigMeta, DiffLine, OsProfile, Session } from "../../types";
import { DeviceIcon } from "../DeviceIcon";
import { Field, Modal, Toggle } from "../Modal";

const BACKUP_OS: OsProfile[] = ["cisco_ios", "cisco_nxos", "kt_nos", "mikrotik"];
export const canBackup = (s: Session) => BACKUP_OS.includes(s.osProfile) && s.protocol !== "serial" && s.deviceType !== "linux_server";

const fmt = (t: number) => new Date(t * 1000).toLocaleString();
const CONTEXT = 3;

type Block = { kind: "lines"; lines: DiffLine[] } | { kind: "fold"; count: number; key: number };

function fold(diff: DiffLine[], expanded: Set<number>): Block[] {
  const keep = new Array(diff.length).fill(false);
  diff.forEach((l, i) => {
    if (l.kind !== "same") {
      for (let j = Math.max(0, i - CONTEXT); j <= Math.min(diff.length - 1, i + CONTEXT); j++) keep[j] = true;
    }
  });
  const show = keep.slice();
  for (const k of expanded) {
    for (let j = k; j < diff.length && !keep[j]; j++) show[j] = true;
  }
  const out: Block[] = [];
  let i = 0;
  while (i < diff.length) {
    const start = i;
    if (show[i]) {
      while (i < diff.length && show[i]) i++;
      out.push({ kind: "lines", lines: diff.slice(start, i) });
    } else {
      while (i < diff.length && !show[i]) i++;
      out.push({ kind: "fold", count: i - start, key: start });
    }
  }
  return out;
}

export function ConfigBackupsDialog({ initial }: { initial: string[] }) {
  const t = useT();
  const sessions = useApp((s) => s.workspace.sessions);
  const st = useApp.getState;

  const [activeTab, setActiveTab] = useState<"device" | "vault">("device");
  const devices = useMemo(() => sessions.filter(canBackup), [sessions]);

  // Device Backup State
  const [metas, setMetas] = useState<ConfigMeta[]>([]);
  const [device, setDevice] = useState<string | null>(initial[0] ?? devices[0]?.id ?? null);
  const [checked, setChecked] = useState<Set<string>>(new Set(initial.filter((id) => devices.some((d) => d.id === id))));
  const [q, setQ] = useState("");
  const [running, setRunning] = useState<Record<string, BulkEvent>>({});
  const [a, setA] = useState<string | null>(null);
  const [b, setB] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"diff" | "view">("diff");
  const [diff, setDiff] = useState<DiffLine[] | null>(null);
  const [text, setText] = useState<string>("");
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  // Vault Backup State
  const [vaultPw, setVaultPw] = useState("");
  const [vaultPw2, setVaultPw2] = useState("");
  const [includeSecrets, setIncludeSecrets] = useState(true);
  const [includeKnownHosts, setIncludeKnownHosts] = useState(true);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMsg, setVaultMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => api.configBackupList().then(setMetas).catch((e) => st().toast("error", errorMessage(e))), [st]);

  useEffect(() => {
    void load();
  }, [load]);

  const versions = useMemo(() => metas.filter((m) => m.sessionId === device).sort((x, y) => y.takenAt - x.takenAt), [metas, device]);

  useEffect(() => {
    setB(versions[0]?.id ?? null);
    setA(versions[1]?.id ?? null);
    setExpanded(new Set());
  }, [device, versions.length]);

  useEffect(() => {
    setDiff(null);
    setText("");
    if (viewMode === "diff" && a && b) {
      void api.configBackupDiff(a, b).then(setDiff).catch(() => setDiff([]));
    } else if (b) {
      void api.configBackupGet(b).then((v) => setText(v.text));
    }
  }, [a, b, viewMode]);

  const isBackingUp = Object.values(running).some((r) => r.status === "running");

  const runBackup = async (ids: string[]) => {
    setRunning(Object.fromEntries(ids.map((id) => [id, { sessionId: id, status: "running" } as BulkEvent])));
    try {
      const s = await api.configBackupRun(ids, (ev) => setRunning((r) => ({ ...r, [ev.sessionId]: ev })));
      st().toast(s.failed ? "error" : "success", `Backup: ${s.changed} changed, ${s.unchanged} unchanged, ${s.failed} failed`);
    } catch (e) {
      st().toast("error", errorMessage(e));
    }
    await load();
  };

  const exportVersion = async (m: ConfigMeta) => {
    const s = sessions.find((x) => x.id === m.sessionId);
    const v = await api.configBackupGet(m.id);
    const dateStr = new Date(m.takenAt * 1000).toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const path = await api.pickSaveFile("Export configuration", `${s?.name ?? "device"}-${dateStr}.cfg`, [
      { name: "Config files", extensions: ["cfg", "txt", "conf"] },
    ]);
    if (!path) return;
    await api.saveTextFile(path, v.text);
    st().toast("success", `Saved ${path}`);
  };

  const removeVersion = async (m: ConfigMeta) => {
    if (!(await api.confirm(`Delete the backup from ${fmt(m.takenAt)}? This cannot be undone.`))) return;
    await api.configBackupDelete(m.id);
    await load();
  };

  const copyConfig = async () => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    st().toast("success", t("copied"));
  };

  const createEncryptedVaultBackup = async () => {
    setVaultMsg(null);
    if (vaultPw.length < 8) return setVaultMsg({ ok: false, text: "Password must be at least 8 characters." });
    if (vaultPw !== vaultPw2) return setVaultMsg({ ok: false, text: "Passwords do not match." });

    const dateStr = new Date().toISOString().slice(0, 10);
    const path = await api.pickSaveFile("Save Encrypted Backup", `nexterm-backup-${dateStr}.nexterm`, [
      { name: "NexTerm Encrypted Backup", extensions: ["nexterm", "pulseterm"] },
    ]);
    if (!path) return;

    setVaultBusy(true);
    try {
      await api.exportBackup(path, vaultPw, includeSecrets, includeKnownHosts);
      setVaultPw("");
      setVaultPw2("");
      setVaultMsg({ ok: true, text: `Successfully exported encrypted backup to ${path}` });
      st().toast("success", "Encrypted backup saved!");
    } catch (e) {
      setVaultMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setVaultBusy(false);
    }
  };

  const exportPlainFormat = async (format: "json" | "csv") => {
    const dateStr = new Date().toISOString().slice(0, 10);
    const ext = format;
    const path = await api.pickSaveFile(`Export ${format.toUpperCase()}`, `nexterm-export-${dateStr}.${ext}`, [
      { name: format.toUpperCase(), extensions: [ext] },
    ]);
    if (!path) return;
    try {
      await api.exportPlain(path, format);
      st().toast("success", `Exported ${format.toUpperCase()} to ${path}`);
    } catch (e) {
      st().toast("error", errorMessage(e));
    }
  };

  const filteredDevices = devices.filter((d) => !q || `${d.name} ${d.host}`.toLowerCase().includes(q.toLowerCase()));
  const blocks = useMemo(() => (diff ? fold(diff, expanded) : []), [diff, expanded]);

  const diffStats = useMemo(() => {
    if (!diff) return { added: 0, removed: 0, same: 0 };
    let added = 0;
    let removed = 0;
    let same = 0;
    for (const l of diff) {
      if (l.kind === "added") added++;
      else if (l.kind === "removed") removed++;
      else same++;
    }
    return { added, removed, same };
  }, [diff]);

  return (
    <Modal
      title={t("backupCenterTitle")}
      icon={<Archive size={17} className="text-cyan-300" />}
      onClose={() => st().closeDialog("configBackups")}
      width="max-w-6xl"
    >
      {/* Top Main Tabs */}
      <div className="mb-4 flex border-b border-navy-700">
        <button
          type="button"
          onClick={() => setActiveTab("device")}
          className={`flex items-center gap-2 border-b-2 px-5 py-2.5 text-xs font-semibold transition ${
            activeTab === "device" ? "border-accent text-accent" : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <HardDrive size={15} />
          {t("deviceBackupsTab")}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("vault")}
          className={`flex items-center gap-2 border-b-2 px-5 py-2.5 text-xs font-semibold transition ${
            activeTab === "vault" ? "border-accent text-accent" : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Shield size={15} />
          {t("vaultBackupTab")}
        </button>
      </div>

      {activeTab === "device" ? (
        /* TAB 1: DEVICE CONFIG BACKUPS & DIFF */
        <div className="grid grid-cols-12 gap-4 h-[580px]">
          {/* Left Column: Device Selector & Batch Backup */}
          <div className="col-span-4 flex flex-col rounded-xl border border-navy-700 bg-navy-950/40 p-3">
            <div className="mb-2 flex items-center gap-2">
              <div className="relative flex-1">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-500" />
                <input
                  className="input pl-8 py-1 text-xs"
                  placeholder={t("filter")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <button
                className="btn-primary shrink-0 py-1 px-2.5 text-[11px]"
                disabled={isBackingUp || checked.size === 0}
                onClick={() => runBackup([...checked])}
                title={t("backupNow")}
              >
                {isBackingUp ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                {t("backupNow")} ({checked.size})
              </button>
            </div>

            <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400 px-1">
              <span>{filteredDevices.length} devices supported</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="hover:text-cyan-300"
                  onClick={() => setChecked(new Set(devices.map((d) => d.id)))}
                >
                  Select all
                </button>
                <span>·</span>
                <button
                  type="button"
                  className="hover:text-cyan-300"
                  onClick={() => setChecked(new Set())}
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1 pr-1">
              {filteredDevices.map((d) => {
                const count = metas.filter((m) => m.sessionId === d.id).length;
                const isSelected = device === d.id;
                const isChecked = checked.has(d.id);
                const runStatus = running[d.id]?.status;

                return (
                  <div
                    key={d.id}
                    onClick={() => setDevice(d.id)}
                    className={`flex items-center gap-2.5 rounded-lg border p-2 text-xs cursor-pointer transition ${
                      isSelected
                        ? "border-cyan-400/80 bg-cyan-500/10 text-cyan-200"
                        : "border-transparent bg-navy-900/60 hover:bg-navy-850 text-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const next = new Set(checked);
                        if (e.target.checked) next.add(d.id);
                        else next.delete(d.id);
                        setChecked(next);
                      }}
                      className="rounded border-navy-600 bg-navy-900 text-cyan-400 focus:ring-0"
                    />
                    <DeviceIcon type={d.deviceType} size={15} />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{d.name}</div>
                      <div className="font-mono text-[10px] text-slate-500 truncate">{d.host}</div>
                    </div>
                    {runStatus === "running" && <Loader2 size={13} className="animate-spin text-cyan-400" />}
                    <span className="rounded bg-navy-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {count} snaps
                    </span>
                  </div>
                );
              })}
              {filteredDevices.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-500">
                  {t("noMatch")}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Versions, Diff & Viewer */}
          <div className="col-span-8 flex flex-col rounded-xl border border-navy-700 bg-navy-950/40 p-4 min-w-0">
            {versions.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-slate-400">
                <FileCode size={36} className="mb-2 text-slate-600" />
                <p className="text-sm font-medium">{t("noBackups")}</p>
                <p className="mt-1 text-xs text-slate-500 max-w-sm">
                  Select this device and click &quot;{t("backupNow")}&quot; to fetch and archive the running configuration.
                </p>
                {device && (
                  <button
                    className="btn-primary mt-4 text-xs"
                    disabled={isBackingUp}
                    onClick={() => runBackup([device])}
                  >
                    <Play size={12} /> Backup {sessions.find((s) => s.id === device)?.name} now
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Top Action & Version Pickers Bar */}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-navy-800 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex rounded-lg border border-navy-700 bg-navy-900 p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode("diff")}
                        className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                          viewMode === "diff" ? "bg-accent/15 text-accent" : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <GitCompare size={13} />
                        {t("compareDiff")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("view")}
                        className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                          viewMode === "view" ? "bg-accent/15 text-accent" : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <FileText size={13} />
                        {t("viewConfig")}
                      </button>
                    </div>

                    {viewMode === "diff" && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-300">
                        <select
                          className="input py-1 text-xs font-mono max-w-[160px]"
                          value={a ?? ""}
                          onChange={(e) => setA(e.target.value || null)}
                        >
                          <option value="">Base version (A)</option>
                          {versions.map((v) => (
                            <option key={v.id} value={v.id}>
                              {fmt(v.takenAt)}
                            </option>
                          ))}
                        </select>
                        <ArrowRightLeft size={12} className="text-slate-500" />
                        <select
                          className="input py-1 text-xs font-mono max-w-[160px]"
                          value={b ?? ""}
                          onChange={(e) => setB(e.target.value || null)}
                        >
                          <option value="">Current version (B)</option>
                          {versions.map((v) => (
                            <option key={v.id} value={v.id}>
                              {fmt(v.takenAt)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Right side operations */}
                  <div className="flex items-center gap-2">
                    {viewMode === "diff" && diff && (
                      <div className="flex items-center gap-2 text-[11px] font-mono mr-2">
                        <span className="text-emerald-400 font-semibold">+{diffStats.added} {t("diffAdded")}</span>
                        <span className="text-red-400 font-semibold">-{diffStats.removed} {t("diffRemoved")}</span>
                      </div>
                    )}

                    {viewMode === "view" && text && (
                      <button className="btn py-1 text-xs" onClick={copyConfig} title="Copy config">
                        <Copy size={12} /> {t("copy")}
                      </button>
                    )}

                    {b && (
                      <button
                        className="btn py-1 text-xs"
                        onClick={() => {
                          const v = versions.find((x) => x.id === b);
                          if (v) void exportVersion(v);
                        }}
                      >
                        <Download size={12} /> {t("exportCfg")}
                      </button>
                    )}

                    {b && (
                      <button
                        className="btn-danger py-1 text-xs"
                        onClick={() => {
                          const v = versions.find((x) => x.id === b);
                          if (v) void removeVersion(v);
                        }}
                        title="Delete selected snapshot"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Diff Viewer Area */}
                {viewMode === "diff" ? (
                  <div className="flex-1 overflow-auto rounded-lg border border-navy-800 bg-navy-950/80 p-3 font-mono text-[11px] leading-relaxed select-text">
                    {diff === null ? (
                      <div className="flex h-full items-center justify-center text-slate-500">
                        <Loader2 size={16} className="animate-spin mr-2" /> Computing difference…
                      </div>
                    ) : diff.length === 0 ? (
                      <div className="flex h-full items-center justify-center text-slate-400">
                        Configurations are identical. No differences detected.
                      </div>
                    ) : (
                      blocks.map((b, idx) => {
                        if (b.kind === "fold") {
                          return (
                            <div
                              key={b.key}
                              onClick={() => {
                                const next = new Set(expanded);
                                next.add(b.key);
                                setExpanded(next);
                              }}
                              className="my-1 cursor-pointer rounded bg-navy-900/60 px-2 py-1 text-center text-slate-500 hover:bg-navy-800 hover:text-cyan-300"
                            >
                              ⋯ {b.count} unchanged lines (click to expand) ⋯
                            </div>
                          );
                        }
                        return (
                          <div key={idx}>
                            {b.lines.map((l, lineIdx) => {
                              const isAdd = l.kind === "added";
                              const isRem = l.kind === "removed";
                              return (
                                <div
                                  key={lineIdx}
                                  className={`flex ${
                                    isAdd
                                      ? "bg-emerald-500/15 text-emerald-200"
                                      : isRem
                                      ? "bg-red-500/15 text-red-200"
                                      : "text-slate-400"
                                  }`}
                                >
                                  <span className="w-6 shrink-0 select-none text-right pr-2 opacity-50">
                                    {isAdd ? "+" : isRem ? "-" : " "}
                                  </span>
                                  <span className="whitespace-pre-wrap break-all">{l.text}</span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  /* Full Text View Area */
                  <div className="flex-1 overflow-auto rounded-lg border border-navy-800 bg-navy-950/80 p-3 font-mono text-[11px] leading-relaxed text-slate-200 select-text whitespace-pre">
                    {text || "Loading configuration…"}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        /* TAB 2: FULL VAULT & WORKSPACE DISASTER RECOVERY */
        <div className="space-y-5 p-2">
          {/* Encrypted Vault Card */}
          <div className="rounded-xl border border-cyan-500/30 bg-gradient-to-br from-cyan-950/30 via-navy-900 to-navy-950 p-5 shadow-lg">
            <div className="flex items-center gap-3 mb-3">
              <div className="rounded-xl bg-cyan-500/10 p-2.5 text-cyan-300 ring-1 ring-cyan-400/30">
                <Lock size={20} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-100">{t("exportVault")}</h3>
                <p className="text-xs text-slate-400">{t("vaultBackupDesc")}</p>
              </div>
            </div>

            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              {t("vaultBackupHelp")}
            </p>

            <div className="grid grid-cols-2 gap-4 max-w-xl mb-4">
              <Field label={t("backupPassword")}>
                <input
                  className="input"
                  type="password"
                  placeholder="At least 8 characters"
                  value={vaultPw}
                  onChange={(e) => setVaultPw(e.target.value)}
                />
              </Field>
              <Field label={t("repeatBackupPassword")}>
                <input
                  className="input"
                  type="password"
                  placeholder="Repeat backup password"
                  value={vaultPw2}
                  onChange={(e) => setVaultPw2(e.target.value)}
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-center gap-6 mb-4">
              <Toggle
                checked={includeSecrets}
                onChange={setIncludeSecrets}
                label="Include credentials & private keys"
              />
              <Toggle
                checked={includeKnownHosts}
                onChange={setIncludeKnownHosts}
                label="Include trusted SSH host keys"
              />
            </div>

            {vaultMsg && (
              <div
                className={`mb-4 rounded-lg p-3 text-xs ${
                  vaultMsg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-red-500/10 text-red-300"
                }`}
              >
                {vaultMsg.text}
              </div>
            )}

            <button
              className="btn-primary py-2 px-4 text-xs font-semibold"
              disabled={vaultBusy || !vaultPw}
              onClick={createEncryptedVaultBackup}
            >
              {vaultBusy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {t("exportVault")}
            </button>
          </div>

          {/* Plain Text Exports Card */}
          <div className="rounded-xl border border-navy-700 bg-navy-900/60 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              {t("exportPlain")}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Export device trees and session configurations in standard open formats for auditing or spreadsheet tracking. Credentials and keys are omitted for safety.
            </p>

            <div className="flex flex-wrap gap-3">
              <button
                className="btn py-2 px-3 text-xs"
                onClick={() => exportPlainFormat("json")}
              >
                <FileJson size={15} className="text-amber-400" />
                {t("exportJson")}
              </button>
              <button
                className="btn py-2 px-3 text-xs"
                onClick={() => exportPlainFormat("csv")}
              >
                <FileSpreadsheet size={15} className="text-emerald-400" />
                {t("exportCsv")}
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
