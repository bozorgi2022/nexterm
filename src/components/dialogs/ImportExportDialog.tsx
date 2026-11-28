import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, FileJson, FileLock2, FileSpreadsheet, FolderOpen } from "lucide-react";
import { useState } from "react";
import { api, errorCode, errorMessage } from "../../lib/ipc";
import { useApp } from "../../store/useApp";
import type { ImportKind, ImportPreview, MergeMode } from "../../types";
import { Field, Modal, Toggle } from "../Modal";

const KINDS: { id: ImportKind | "auto"; label: string; ext: string[] }[] = [
  { id: "auto", label: "Auto-detect", ext: ["pulseterm", "mxtsessions", "reg", "csv", "json", "*"] },
  { id: "pulseterm_backup", label: "PulseTerm backup (.pulseterm)", ext: ["pulseterm"] },
  { id: "mobaxterm", label: "MobaXterm (.mxtsessions)", ext: ["mxtsessions", "mobaconf"] },
  { id: "ssh_config", label: "OpenSSH ~/.ssh/config", ext: ["*"] },
  { id: "putty", label: "PuTTY registry export (.reg)", ext: ["reg"] },
  { id: "csv", label: "CSV", ext: ["csv"] },
  { id: "json", label: "JSON", ext: ["json"] },
];

export function ImportExportDialog({ initial }: { initial: "import" | "export" }) {
  const [tab, setTab] = useState(initial);
  const st = useApp.getState;
  return (
    <Modal
      title={
        <span className="flex gap-1">
          {(["import", "export"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-md px-3 py-1 capitalize ${tab === t ? "bg-cyan-500/15 text-cyan-200" : "text-slate-400 hover:text-slate-200"}`}>
              {t === "import" ? <ArrowDownToLine size={13} className="mr-1 inline" /> : <ArrowUpFromLine size={13} className="mr-1 inline" />}
              {t}
            </button>
          ))}
        </span>
      }
      onClose={() => st().closeDialog("importExport")}
      width="max-w-3xl"
    >
      {tab === "import" ? <ImportPane /> : <ExportPane />}
    </Modal>
  );
}

function ExportPane() {
  const st = useApp.getState;
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [secrets, setSecrets] = useState(true);
  const [knownHosts, setKnownHosts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const encrypted = async () => {
    setErr("");
    if (pw.length < 8) return setErr("Backup password must be at least 8 characters.");
    if (pw !== pw2) return setErr("Passwords do not match.");
    const path = await api.pickSaveFile("Save encrypted backup", `pulseterm-backup-${new Date().toISOString().slice(0, 10)}.pulseterm`, [
      { name: "PulseTerm backup", extensions: ["pulseterm"] },
    ]);
    if (!path) return;
    setBusy(true);
    try {
      await api.exportBackup(path, pw, secrets, knownHosts);
      setPw("");
      setPw2("");
      st().toast("success", `Encrypted backup written to ${path}`);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const plain = async (format: "json" | "csv") => {
    const path = await api.pickSaveFile(`Export ${format.toUpperCase()}`, `pulseterm-hosts.${format}`, [{ name: format.toUpperCase(), extensions: [format] }]);
    if (!path) return;
    try {
      await api.exportPlain(path, format);
      st().toast("success", `Exported to ${path}`);
    } catch (e) {
      st().toast("error", errorMessage(e));
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-cyan-400/30 bg-cyan-500/5 p-4">
        <h3 className="mb-1 flex items-center gap-2 text-[13px] font-semibold text-slate-100">
          <FileLock2 size={15} className="text-cyan-300" /> Encrypted backup (.pulseterm)
        </h3>
        <p className="mb-3 text-[12px] text-slate-400">
          Folders, hosts, macros, credential profiles{secrets ? " and their secrets" : ""}, sealed with AES-256-GCM using a key derived by Argon2id from a
          backup password that is independent of your master password.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Backup password">
            <input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <Field label="Repeat password">
            <input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </Field>
        </div>
        <div className="mt-2 grid grid-cols-2">
          <Toggle checked={secrets} onChange={setSecrets} label="Include passwords & private keys" hint="Off = profiles exported without secrets" />
          <Toggle checked={knownHosts} onChange={setKnownHosts} label="Include trusted host keys" />
        </div>
        {err && <div className="mt-2 rounded bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{err}</div>}
        <div className="mt-3 flex justify-end">
          <button className="btn-primary" disabled={busy} onClick={encrypted}>
            {busy ? "Encrypting…" : "Export encrypted backup"}
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-navy-700 p-4">
        <h3 className="mb-1 text-[13px] font-semibold text-slate-100">Structure only (no secrets)</h3>
        <p className="mb-3 text-[12px] text-amber-200/80">
          <AlertTriangle size={12} className="mr-1 inline" /> Plain files are not encrypted: they contain host names / IPs, but never passwords or keys.
        </p>
        <div className="flex gap-2">
          <button className="btn" onClick={() => plain("json")}>
            <FileJson size={13} /> Export JSON
          </button>
          <button className="btn" onClick={() => plain("csv")}>
            <FileSpreadsheet size={13} /> Export CSV
          </button>
        </div>
      </section>
    </div>
  );
}

function ImportPane() {
  const st = useApp.getState;
  const [kind, setKind] = useState<ImportKind | "auto">("auto");
  const [path, setPath] = useState("");
  const [password, setPassword] = useState("");
  const [needPw, setNeedPw] = useState(false);
  const [mode, setMode] = useState<MergeMode>("merge");
  const [preview, setPreview] = useState<{ token: string; kind: ImportKind; preview: ImportPreview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const reset = () => {
    if (preview) void api.importDiscard(preview.token);
    setPreview(null);
  };

  const browse = async () => {
    const k = KINDS.find((x) => x.id === kind)!;
    const p = await api.pickOpenFile("Choose file to import", k.ext.includes("*") ? undefined : [{ name: k.label, extensions: k.ext }]);
    if (p) {
      setPath(p);
      reset();
      setNeedPw(p.toLowerCase().endsWith(".pulseterm") || kind === "pulseterm_backup");
    }
  };
  const useSshConfig = async () => {
    const p = await api.defaultSshConfigPath();
    if (!p) return setErr("No ~/.ssh/config found.");
    setKind("ssh_config");
    setPath(p);
    reset();
  };

  const runPreview = async (m = mode) => {
    setErr("");
    if (!path) return setErr("Choose a file first.");
    setBusy(true);
    try {
      reset();
      setPreview(await api.importPreview(path, kind === "auto" ? null : kind, password || null, m));
    } catch (e) {
      if (errorCode(e) === "password_required") {
        setNeedPw(true);
        setErr("This backup is encrypted — enter its password.");
      } else if (errorCode(e) === "invalid_password") setErr("Wrong backup password (or the file was modified).");
      else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!preview) return;
    if (mode === "replace" && !(await api.confirm("Replace ALL current folders, sessions, macros and credentials with the imported data?"))) return;
    setBusy(true);
    try {
      const r = await api.importApply(preview.token, mode);
      setPreview(null);
      setPassword("");
      await st().loadAll();
      st().toast("success", `Imported: ${r.newSessions} new, ${r.updatedSessions} updated sessions`);
      st().closeDialog("importExport");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const p = preview?.preview;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Field label="Format">
          <select className="input" value={kind} onChange={(e) => (setKind(e.target.value as ImportKind | "auto"), reset())}>
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="col-span-2">
          <Field label="File">
            <div className="flex gap-2">
              <input className="input font-mono text-[12px]" value={path} onChange={(e) => (setPath(e.target.value), reset())} placeholder="C:\path\to\file" />
              <button className="btn" onClick={browse}>
                <FolderOpen size={13} /> Browse
              </button>
            </div>
          </Field>
          <button className="mt-1 text-[11px] text-cyan-300 hover:underline" onClick={useSshConfig}>
            Use my ~/.ssh/config
          </button>
        </div>
      </div>
      {(needPw || kind === "pulseterm_backup") && (
        <Field label="Backup password">
          <input className="input" type="password" value={password} onChange={(e) => (setPassword(e.target.value), reset())} />
        </Field>
      )}
      <div className="flex items-center gap-2">
        <span className="label mb-0">Mode</span>
        {(["merge", "replace"] as MergeMode[]).map((m) => (
          <button
            key={m}
            className={`chip ${mode === m ? (m === "replace" ? "border-red-400/60 bg-red-500/15 text-red-200" : "chip-active") : ""}`}
            onClick={() => {
              setMode(m);
              if (preview) void runPreview(m);
            }}
          >
            {m === "merge" ? "Merge (add / update)" : "Replace everything"}
          </button>
        ))}
        <span className="flex-1" />
        <button className="btn" disabled={busy || !path} onClick={() => runPreview()}>
          {busy && !preview ? "Reading…" : "Preview"}
        </button>
      </div>
      {err && <div className="rounded bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{err}</div>}

      {p && (
        <div className="rounded-lg border border-navy-700">
          <div className="grid grid-cols-4 gap-px bg-navy-700 text-center text-[12px]">
            <Count n={p.newSessions} label="new sessions" color="text-emerald-300" />
            <Count n={p.updatedSessions} label="updated" color="text-amber-300" />
            <Count n={p.unchangedSessions} label="unchanged" color="text-slate-400" />
            <Count n={mode === "replace" ? p.removedSessions : p.newFolders} label={mode === "replace" ? "removed" : "new folders"} color={mode === "replace" ? "text-red-300" : "text-cyan-300"} />
          </div>
          <div className="px-3 py-2 text-[11px] text-slate-500">
            Source: {p.source} · {p.newCredentials} new / {p.updatedCredentials} updated credentials · {p.newMacros} new macros
          </div>
          <div className="max-h-56 overflow-y-auto border-t border-navy-700">
            <table className="w-full text-[12px]">
              <tbody>
                {p.items.map((it, i) => (
                  <tr key={i} className="border-b border-navy-800">
                    <td className="px-3 py-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          it.action === "new" ? "bg-emerald-500/15 text-emerald-300" : it.action === "update" ? "bg-amber-500/15 text-amber-300" : "bg-navy-700 text-slate-400"
                        }`}
                      >
                        {it.action}
                      </span>
                    </td>
                    <td className="px-2 py-1 text-slate-200">{it.name}</td>
                    <td className="px-2 py-1 font-mono text-slate-400">{it.host}</td>
                    <td className="px-2 py-1 text-slate-500">{it.folder}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.warnings.length > 0 && (
            <div className="max-h-24 overflow-y-auto border-t border-navy-700 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200/80">
              {p.warnings.map((w, i) => (
                <div key={i}>⚠ {w}</div>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 border-t border-navy-700 p-3">
            <button className="btn" onClick={reset}>
              Discard
            </button>
            <button className={mode === "replace" ? "btn-danger" : "btn-primary"} disabled={busy} onClick={apply}>
              {mode === "replace" ? "Replace with imported data" : "Apply merge"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Count({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <div className="bg-navy-900 py-3">
      <div className={`text-xl font-semibold ${color}`}>{n}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </div>
  );
}
