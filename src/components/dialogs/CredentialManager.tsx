import { Copy, FolderOpen, KeyRound, Plus, Trash2, User, Users } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "../../lib/ipc";
import { useT } from "../../lib/i18n";
import { useApp } from "../../store/useApp";
import type { CredentialMeta } from "../../types";
import { Field, Modal, Toggle } from "../Modal";

interface Draft {
  id: string;
  name: string;
  username: string;
  password: string;
  passphrase: string;
  enablePassword: string;
  keyPath: string;
  shared: boolean;
  notes: string;
  clear: string[];
}

const blank: Draft = { id: "", name: "", username: "", password: "", passphrase: "", enablePassword: "", keyPath: "", shared: true, notes: "", clear: [] };

export function CredentialManager() {
  const t = useT();
  const credentials = useApp((s) => s.credentials);
  const sessions = useApp((s) => s.workspace.sessions);
  const clipSecs = useApp((s) => s.settings.clipboardClearSecs);
  const st = useApp.getState;
  const [sel, setSel] = useState<CredentialMeta | null>(credentials.find((c) => c.shared) ?? null);
  const [d, setD] = useState<Draft>(() => (sel ? fromMeta(sel) : blank));
  const [err, setErr] = useState("");
  const [showPrivate, setShowPrivate] = useState(false);

  function fromMeta(c: CredentialMeta): Draft {
    return { ...blank, id: c.id, name: c.name, username: c.username, shared: c.shared, notes: c.notes };
  }
  const pick = (c: CredentialMeta | null) => {
    setSel(c);
    setD(c ? fromMeta(c) : blank);
    setErr("");
  };
  const usage = (id: string) => sessions.filter((s) => s.credentialId === id).length;
  const list = credentials.filter((c) => showPrivate || c.shared);

  const save = async () => {
    setErr("");
    if (!d.name.trim()) return setErr("Name is required.");
    try {
      const meta = await api.credentialSave({
        id: d.id,
        name: d.name.trim(),
        username: d.username,
        password: d.password || undefined,
        passphrase: d.passphrase || undefined,
        enablePassword: d.enablePassword || undefined,
        privateKeyPath: d.keyPath || undefined,
        shared: d.shared,
        notes: d.notes,
        clear: d.clear,
      });
      await st().refreshCredentials();
      pick(meta);
      st().toast("success", `Credential "${meta.name}" saved to the vault`);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  const remove = async () => {
    if (!sel) return;
    const n = usage(sel.id);
    if (!(await api.confirm(`Delete credential "${sel.name}"?${n ? ` ${n} session(s) use it and will ask for a password on connect.` : ""}`))) return;
    await api.credentialDelete(sel.id);
    await st().refreshCredentials();
    await st().loadAll();
    pick(null);
  };
  const copy = async (field: "password" | "passphrase" | "enablePassword" | "username") => {
    if (!sel) return;
    try {
      await api.credentialCopySecret(sel.id, field);
      st().toast("info", field === "username" ? "Username copied" : `Copied — clipboard clears in ${clipSecs}s`);
    } catch (e) {
      st().toast("error", errorMessage(e));
    }
  };
  const toggleClear = (f: string) => setD((x) => ({ ...x, clear: x.clear.includes(f) ? x.clear.filter((c) => c !== f) : [...x.clear, f] }));

  return (
    <Modal title={t("credentials")} icon={<KeyRound size={16} className="text-cyan-300" />} onClose={() => st().closeDialog("credentials")} width="max-w-4xl">
      <div className="flex min-h-[420px] gap-4">
        <div className="flex w-64 shrink-0 flex-col">
          <button className="btn mb-2 justify-center" onClick={() => pick(null)}>
            <Plus size={13} /> {t("newCredential")}
          </button>
          <div className="flex-1 space-y-1 overflow-y-auto">
            {list.map((c) => (
              <button
                key={c.id}
                onClick={() => pick(c)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left ${sel?.id === c.id ? "bg-cyan-500/15 ring-1 ring-cyan-400/40" : "hover:bg-navy-800"}`}
              >
                {c.shared ? <Users size={14} className="text-cyan-300" /> : <User size={14} className="text-slate-500" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-slate-200">{c.name}</span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {c.username || "—"} · {[c.hasPassword && "pw", c.hasPrivateKey && "key", c.hasEnablePassword && "enable"].filter(Boolean).join(" + ") || "empty"} · {usage(c.id)} host(s)
                  </span>
                </span>
              </button>
            ))}
          </div>
          <div className="pt-2">
            <Toggle checked={showPrivate} onChange={setShowPrivate} label="Show host-private credentials" />
          </div>
        </div>

        <div className="flex-1 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Profile name">
              <input className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Access switches — floor 3" />
            </Field>
            <Field label="Username">
              <div className="flex gap-1">
                <input className="input" value={d.username} onChange={(e) => setD({ ...d, username: e.target.value })} />
                {sel && (
                  <button className="icon-btn" title="Copy username" onClick={() => copy("username")}>
                    <Copy size={13} />
                  </button>
                )}
              </div>
            </Field>
            <SecretField label="Password" has={sel?.hasPassword} value={d.password} onChange={(v) => setD({ ...d, password: v })} onCopy={() => copy("password")} cleared={d.clear.includes("password")} onClear={() => toggleClear("password")} />
            <SecretField label="Enable secret (Cisco)" has={sel?.hasEnablePassword} value={d.enablePassword} onChange={(v) => setD({ ...d, enablePassword: v })} onCopy={() => copy("enablePassword")} cleared={d.clear.includes("enablePassword")} onClear={() => toggleClear("enablePassword")} />
            <div className="col-span-2">
              <Field label={`SSH private key ${sel?.hasPrivateKey ? "· stored" : ""}`} hint="Read and encrypted by the backend; the key never passes through the UI.">
                <div className="flex gap-2">
                  <input className="input font-mono" value={d.keyPath} onChange={(e) => setD({ ...d, keyPath: e.target.value })} placeholder={sel?.hasPrivateKey ? "(keep stored key)" : "path to id_ed25519 / id_rsa"} />
                  <button className="btn" onClick={async () => setD({ ...d, keyPath: (await api.pickOpenFile("Choose private key")) ?? d.keyPath })}>
                    <FolderOpen size={13} />
                  </button>
                  {sel?.hasPrivateKey && (
                    <button className={`btn ${d.clear.includes("privateKey") ? "border-red-400/60 text-red-300" : ""}`} onClick={() => toggleClear("privateKey")}>
                      {d.clear.includes("privateKey") ? "Will remove" : "Remove key"}
                    </button>
                  )}
                </div>
              </Field>
            </div>
            <SecretField label="Key passphrase" has={sel?.hasPassphrase} value={d.passphrase} onChange={(v) => setD({ ...d, passphrase: v })} onCopy={() => copy("passphrase")} cleared={d.clear.includes("passphrase")} onClear={() => toggleClear("passphrase")} />
            <Field label="Notes">
              <input className="input" value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
            </Field>
          </div>
          <Toggle checked={d.shared} onChange={(v) => setD({ ...d, shared: v })} label="Shared credential profile" hint="Selectable for any number of hosts (e.g. all access switches)." />
          {err && <div className="rounded bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{err}</div>}
          <div className="flex items-center gap-2 border-t border-navy-700 pt-3">
            {sel && (
              <button className="btn-danger" onClick={remove}>
                <Trash2 size={13} /> {t("delete")}
              </button>
            )}
            <span className="flex-1" />
            <button className="btn-primary" onClick={save}>
              {sel ? t("save") : t("newCredential")}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function SecretField(props: { label: string; has?: boolean; value: string; onChange: (v: string) => void; onCopy: () => void; cleared: boolean; onClear: () => void }) {
  return (
    <Field label={`${props.label}${props.has ? " · stored" : ""}`}>
      <div className="flex gap-1">
        <input
          className={`input ${props.cleared ? "line-through opacity-50" : ""}`}
          type="password"
          autoComplete="new-password"
          value={props.value}
          placeholder={props.has ? "•••••••• (unchanged)" : ""}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.has && (
          <>
            <button className="icon-btn" title="Copy (auto-clears clipboard)" onClick={props.onCopy}>
              <Copy size={13} />
            </button>
            <button className={`icon-btn ${props.cleared ? "text-red-300" : ""}`} title={props.cleared ? "Undo remove" : "Remove stored value"} onClick={props.onClear}>
              <Trash2 size={13} />
            </button>
          </>
        )}
      </div>
    </Field>
  );
}
