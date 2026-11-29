import { FolderOpen, KeyRound, RefreshCw, Server, Sliders, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../../lib/ipc";
import { effectiveCredential, folderPath, isDescendant, moveFolder } from "../../lib/tree";
import { useT } from "../../lib/i18n";
import { uid, useApp } from "../../store/useApp";
import {
  DEFAULT_SERIAL,
  DEVICE_LABELS,
  OS_LABELS,
  type DeviceType,
  type Folder,
  type OsProfile,
  type PortInfo,
  type Protocol,
  type SerialConfig,
  type Session,
} from "../../types";
import { DeviceIcon } from "../DeviceIcon";
import { Field, Modal, Toggle } from "../Modal";

const ENABLE_PROFILES: OsProfile[] = ["cisco_ios", "cisco_nxos", "kt_nos", "generic"];
const BAUD_RATES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400];

const DEFAULT_OS: Record<DeviceType, OsProfile> = {
  linux_server: "linux",
  core: "cisco_ios",
  distribution: "cisco_ios",
  access: "cisco_ios",
  industrial: "kt_nos",
  router_firewall: "generic",
  mikrotik: "mikrotik",
  other: "generic",
};

function blankSession(folderId: string | null): Session {
  return {
    id: "",
    name: "",
    host: "",
    port: 22,
    protocol: "ssh",
    deviceType: "linux_server",
    osProfile: "linux",
    description: "",
    unit: "",
    floor: "",
    role: "",
    tags: [],
    folderId,
    order: 0,
    username: "",
    authMethod: "password",
    credentialId: null,
    jumpHostId: null,
    legacyAlgorithms: false,
    sftpEnabled: true,
    keepaliveSecs: 30,
    autoEnable: true,
    serial: { ...DEFAULT_SERIAL },
  };
}

type CredMode = "profile" | "private" | "none";
type EditorTab = "quick" | "advanced";

export function SessionEditor({ session, folderId }: { session: Session | null; folderId: string | null }) {
  const t = useT();
  const workspace = useApp((s) => s.workspace);
  const credentials = useApp((s) => s.credentials);
  const st = useApp.getState;

  const [tab, setTab] = useState<EditorTab>("quick");
  const [d, setD] = useState<Session>(() => (session ? structuredClone(session) : blankSession(folderId)));
  const existingCred = credentials.find((c) => c.id === d.credentialId);

  const [mode, setMode] = useState<CredMode>(() => {
    if (d.credentialId) return existingCred?.shared ? "profile" : "private";
    return "private";
  });

  const [saveToVault, setSaveToVault] = useState<boolean>(true);

  const [password, setPassword] = useState("");
  const [keyPath, setKeyPath] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [tagText, setTagText] = useState(d.tags.join(", "));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ports, setPorts] = useState<PortInfo[]>([]);

  const serial = d.protocol === "serial";
  const loadPorts = () => api.serialPortsList().then(setPorts).catch(() => setPorts([]));

  useEffect(() => {
    if (serial) void loadPorts();
  }, [serial]);

  const set = <K extends keyof Session>(k: K, v: Session[K]) => setD((x) => ({ ...x, [k]: v }));
  const setSerial = <K extends keyof SerialConfig>(k: K, v: SerialConfig[K]) => setD((x) => ({ ...x, serial: { ...x.serial, [k]: v } }));

  const folders = useMemo(
    () => workspace.folders.map((f) => ({ id: f.id, path: folderPath(workspace, f.id).join(" / ") })).sort((a, b) => a.path.localeCompare(b.path)),
    [workspace],
  );

  const jumpCandidates = workspace.sessions.filter((s) => s.id !== d.id && s.protocol === "ssh");
  const shared = credentials.filter((c) => c.shared);
  const privateCred = existingCred && !existingCred.shared ? existingCred : undefined;
  const inherited = effectiveCredential(workspace, { ...d, credentialId: null });

  const changeDevice = (devType: DeviceType) =>
    setD((x) => ({
      ...x,
      deviceType: devType,
      osProfile: DEFAULT_OS[devType],
      legacyAlgorithms: devType !== "linux_server" && devType !== "other",
      sftpEnabled: devType === "linux_server",
      authMethod: devType === "industrial" ? "pty_interactive" : x.authMethod,
    }));

  const DEFAULT_PORT: Record<Protocol, number> = { ssh: 22, telnet: 23, serial: 0 };
  const changeProtocol = (p: Protocol) =>
    setD((x) => ({
      ...x,
      protocol: p,
      port: x.port === DEFAULT_PORT[x.protocol] || p === "serial" || x.protocol === "serial" ? DEFAULT_PORT[p] : x.port,
      host: p === "serial" || x.protocol === "serial" ? "" : x.host,
      authMethod: p === "ssh" ? (x.authMethod === "pty_interactive" ? "password" : x.authMethod) : "pty_interactive",
      sftpEnabled: p === "ssh" && x.sftpEnabled,
      jumpHostId: p === "ssh" ? x.jumpHostId : null,
    }));

  const save = async () => {
    setErr("");
    if (!d.host.trim() || /\s/.test(d.host.trim())) return setErr(serial ? "Choose a serial port (e.g. COM3 or /dev/ttyUSB0)." : "A valid host / IP is required.");
    if (!serial && !(d.port >= 1 && d.port <= 65535)) return setErr("Port must be between 1 and 65535.");

    setBusy(true);
    try {
      let next: Session = {
        ...d,
        host: d.host.trim(),
        name: d.name.trim() || d.host.trim(),
        tags: tagText.split(/[,;]/).map((t) => t.trim()).filter(Boolean),
      };

      if (!saveToVault) {
        next.credentialId = null;
      } else if (tab === "quick" || mode === "private") {
        // In Quick tab or explicit Private mode, save/update private credential in vault
        if (password || keyPath || passphrase || next.username || privateCred) {
          const meta = await api.credentialSave({
            id: privateCred?.id ?? "",
            name: `${next.name} (${next.host || "host"})`,
            username: next.username,
            password: password || undefined,
            privateKeyPath: keyPath || undefined,
            passphrase: passphrase || undefined,
            shared: false,
            notes: `Private credential for ${next.host}`,
          });
          next = { ...next, credentialId: meta.id };
          if (password && next.protocol === "ssh") {
            next.authMethod = "password";
          }
          await st().refreshCredentials();
        }
      } else if (mode === "profile") {
        const pCred = credentials.find((c) => c.id === d.credentialId);
        if (pCred) {
          next.credentialId = pCred.id;
          if (!next.username && pCred.username) {
            next.username = pCred.username;
          }
          if (pCred.hasPrivateKey) {
            next.authMethod = "public_key";
          } else if (next.authMethod !== "keyboard_interactive" && next.authMethod !== "pty_interactive") {
            next.authMethod = "password";
          }
        } else {
          next.credentialId = null;
        }
      } else {
        // mode === "none" (explicitly selected in Advanced tab)
        next.credentialId = null;
      }

      const ws = st().workspace;
      if (next.id) {
        await st().saveWorkspace({ ...ws, sessions: ws.sessions.map((s) => (s.id === next.id ? next : s)) });
      } else {
        next = { ...next, id: uid(), order: Math.max(0, ...ws.sessions.map((s) => s.order)) + 1 };
        await st().saveWorkspace({ ...ws, sessions: [...ws.sessions, next] });
        if (next.folderId) st().toggleFolder(next.folderId, true);
      }
      st().closeDialog("sessionEditor");
      st().toast("success", `${t("save")}: ${next.name}`);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={session ? `${t("edit")} — ${session.name || session.host}` : t("newSession")}
      icon={<Server size={16} className="text-cyan-300" />}
      onClose={() => st().closeDialog("sessionEditor")}
      width="max-w-2xl"
      footer={
        <>
          {err && <span className="mr-auto text-[12px] text-red-300">{err}</span>}
          <button className="btn" onClick={() => st().closeDialog("sessionEditor")}>
            {t("cancel")}
          </button>
          <button className="btn-primary" disabled={busy} onClick={save}>
            {busy ? t("saving") : t("save")}
          </button>
        </>
      }
    >
      {/* Top Tab Switcher */}
      <div className="mb-4 flex border-b border-navy-700">
        <button
          type="button"
          onClick={() => setTab("quick")}
          className={`flex items-center gap-1.5 border-b-2 px-4 py-2 text-xs font-semibold transition ${
            tab === "quick" ? "border-accent text-accent" : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Sparkles size={14} />
          {t("quickSetup")}
        </button>
        <button
          type="button"
          onClick={() => setTab("advanced")}
          className={`flex items-center gap-1.5 border-b-2 px-4 py-2 text-xs font-semibold transition ${
            tab === "advanced" ? "border-accent text-accent" : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Sliders size={14} />
          {t("advancedSetup")}
        </button>
      </div>

      {tab === "quick" ? (
        /* QUICK SETUP MODE */
        <div className="space-y-3.5">
          <div className="grid grid-cols-6 gap-3">
            <div className="col-span-2">
              <Field label={t("protocol")}>
                <select className="input" value={d.protocol} onChange={(e) => changeProtocol(e.target.value as Protocol)}>
                  <option value="ssh">SSH v2</option>
                  <option value="telnet">Telnet</option>
                  <option value="serial">Serial console</option>
                </select>
              </Field>
            </div>

            {serial ? (
              <>
                <div className="col-span-3">
                  <Field label={t("serialPort")}>
                    <div className="flex gap-1">
                      <input
                        className="input font-mono"
                        list="pt-serial-ports-quick"
                        autoFocus
                        value={d.host}
                        onChange={(e) => set("host", e.target.value)}
                        placeholder="COM3 / /dev/ttyUSB0"
                        spellCheck={false}
                      />
                      <datalist id="pt-serial-ports-quick">
                        {ports.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.description}
                          </option>
                        ))}
                      </datalist>
                      <button className="icon-btn h-[34px] w-[34px]" title="Rescan ports" onClick={loadPorts}>
                        <RefreshCw size={13} />
                      </button>
                    </div>
                  </Field>
                </div>
                <div className="col-span-1">
                  <Field label={t("baudRate")}>
                    <select className="input" value={d.serial.baudRate} onChange={(e) => setSerial("baudRate", Number(e.target.value))}>
                      {BAUD_RATES.map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              </>
            ) : (
              <>
                <div className="col-span-3">
                  <Field label={t("hostIp")}>
                    <input className="input font-mono" autoFocus value={d.host} onChange={(e) => set("host", e.target.value)} placeholder="192.168.1.1" spellCheck={false} />
                  </Field>
                </div>
                <div className="col-span-1">
                  <Field label={t("port")}>
                    <input className="input font-mono" type="number" min={1} max={65535} value={d.port} onChange={(e) => set("port", Number(e.target.value))} />
                  </Field>
                </div>
              </>
            )}

            <div className="col-span-3">
              <Field label={t("namePh")}>
                <input className="input" value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="Main-Switch-01" />
              </Field>
            </div>

            <div className="col-span-3">
              <Field label={t("folderLabel")}>
                <select className="input" value={d.folderId ?? ""} onChange={(e) => set("folderId", e.target.value || null)}>
                  <option value="">{t("topLevel")}</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.path}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>

          {/* Credentials Box */}
          <div className="rounded-xl border border-navy-700 bg-navy-950/50 p-3.5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <KeyRound size={14} className="text-cyan-300" />
              <span>{t("authTitle")}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label={t("username")}>
                <input className="input" value={d.username} onChange={(e) => set("username", e.target.value)} placeholder="admin / root" />
              </Field>

              <Field
                label={t("password")}
                hint={
                  privateCred?.hasPassword ? (
                    <span className="text-[10px] text-emerald-400 font-normal">
                      ✓ رمز عبور ذخیره‌شده
                    </span>
                  ) : undefined
                }
              >
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (e.target.value && !saveToVault) {
                      setSaveToVault(true);
                    }
                  }}
                  placeholder={privateCred?.hasPassword ? "•••••••• (برای تغییر وارد کنید)" : "رمز عبور..."}
                />
              </Field>
            </div>

            {/* Save to vault prompt checkbox */}
            <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-3">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-navy-600 bg-navy-900 text-cyan-400 focus:ring-0 cursor-pointer"
                  checked={saveToVault}
                  onChange={(e) => setSaveToVault(e.target.checked)}
                />
                <div className="flex-1">
                  <span className="text-xs font-semibold text-cyan-200">{t("saveToVaultAutoLogin")}</span>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{t("saveToVaultAutoLoginHint")}</p>
                </div>
              </label>
            </div>
          </div>

          {/* Quick Device Category Selector */}
          <div>
            <span className="label">{t("deviceType")}</span>
            <div className="grid grid-cols-4 gap-2">
              {(["linux_server", "core", "distribution", "industrial"] as DeviceType[]).map((dt) => {
                const active = d.deviceType === dt;
                return (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => changeDevice(dt)}
                    className={`flex items-center gap-2 rounded-lg border p-2 text-left text-xs transition ${
                      active ? "border-cyan-400/80 bg-cyan-500/10 text-cyan-200" : "border-navy-700 bg-navy-850 text-slate-300 hover:border-navy-600"
                    }`}
                  >
                    <DeviceIcon type={dt} size={15} />
                    <span className="truncate">{DEVICE_LABELS[dt]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* ADVANCED SETUP MODE */
        <div className="space-y-4">
          <div className="grid grid-cols-6 gap-3">
            <div className="col-span-3">
              <Field label={t("deviceType")}>
                <select className="input" value={d.deviceType} onChange={(e) => changeDevice(e.target.value as DeviceType)}>
                  {Object.entries(DEVICE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="col-span-3">
              <Field label={t("osProfile")}>
                <select className="input" value={d.osProfile} onChange={(e) => set("osProfile", e.target.value as OsProfile)}>
                  {Object.entries(OS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {d.protocol === "ssh" && (
              <div className="col-span-3">
                <Field label={t("jumpHost")}>
                  <select className="input" value={d.jumpHostId ?? ""} onChange={(e) => set("jumpHostId", e.target.value || null)}>
                    <option value="">{t("directConnection")}</option>
                    {jumpCandidates.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.host})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}

            <div className="col-span-3">
              <Field label={t("keepalive")}>
                <input className="input" type="number" min={0} value={d.keepaliveSecs} onChange={(e) => set("keepaliveSecs", Math.max(0, Number(e.target.value)))} />
              </Field>
            </div>

            {d.protocol === "ssh" && (
              <div className="col-span-6">
                <Toggle checked={d.sftpEnabled} onChange={(v) => set("sftpEnabled", v)} label={t("sftpEnabled")} />
              </div>
            )}

            {ENABLE_PROFILES.includes(d.osProfile) && (
              <div className="col-span-6">
                <Toggle checked={d.autoEnable} onChange={(v) => set("autoEnable", v)} label={t("autoEnable")} />
              </div>
            )}
          </div>

          {/* Credential Profile Detailed Selector */}
          <div className="rounded-xl border border-navy-700 bg-navy-950/40 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">{t("authMethod")}</span>
              <div className="flex gap-1">
                {(
                  [
                    ["private", "Private host credential"],
                    ["profile", "Shared credential profile"],
                    ["none", inherited.fromFolder ? `Folder default` : "Prompt on connect"],
                  ] as [CredMode, string][]
                ).map(([m, label]) => (
                  <button key={m} type="button" className={`chip ${mode === m ? "chip-active" : ""}`} onClick={() => setMode(m)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {mode === "profile" && (
              <Field label="Shared Profile">
                <select className="input" value={existingCred?.shared ? d.credentialId ?? "" : ""} onChange={(e) => set("credentialId", e.target.value || null)}>
                  <option value="">— choose profile —</option>
                  {shared.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.username || "no user"})
                    </option>
                  ))}
                </select>
              </Field>
            )}

            {mode === "private" && d.protocol === "ssh" && (
              <div className="space-y-2">
                <Field label="Private key file (OpenSSH / PEM)">
                  <div className="flex gap-2">
                    <input className="input font-mono" value={keyPath} onChange={(e) => setKeyPath(e.target.value)} placeholder="~/.ssh/id_ed25519" />
                    <button className="btn" type="button" onClick={async () => setKeyPath((await api.pickOpenFile("Choose private key")) ?? keyPath)}>
                      <FolderOpen size={13} /> Browse
                    </button>
                  </div>
                </Field>
                <Field label="Key passphrase">
                  <input className="input" type="password" autoComplete="new-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
                </Field>
              </div>
            )}
          </div>

          {/* Metadata & Tagging */}
          <div className="grid grid-cols-6 gap-3">
            <div className="col-span-2">
              <Field label={t("description")}>
                <input className="input" value={d.description} onChange={(e) => set("description", e.target.value)} placeholder="Server room A" />
              </Field>
            </div>
            <div className="col-span-1">
              <Field label={t("unit")}>
                <input className="input" value={d.unit} onChange={(e) => set("unit", e.target.value)} placeholder="U12" />
              </Field>
            </div>
            <div className="col-span-1">
              <Field label={t("floor")}>
                <input className="input" value={d.floor} onChange={(e) => set("floor", e.target.value)} placeholder="2F" />
              </Field>
            </div>
            <div className="col-span-2">
              <Field label={t("role")}>
                <input className="input" value={d.role} onChange={(e) => set("role", e.target.value)} placeholder="Distribution switch" />
              </Field>
            </div>
            <div className="col-span-6">
              <Field label={t("tags")}>
                <input className="input" value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="datacenter, core, cisco" />
              </Field>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

const FOLDER_COLORS = ["#22d3ee", "#34d399", "#fbbf24", "#f87171", "#c084fc", "#60a5fa", "#f472b6", "#94a3b8"];

export function FolderEditor({ folder, parentId }: { folder: Folder | null; parentId: string | null }) {
  const t = useT();
  const workspace = useApp((s) => s.workspace);
  const credentials = useApp((s) => s.credentials);
  const [name, setName] = useState(folder?.name ?? "");
  const [targetParentId, setTargetParentId] = useState<string | null>(folder?.parentId ?? parentId);
  const [credId, setCredId] = useState<string>(folder?.defaultCredentialId ?? "");
  const [color, setColor] = useState<string | null>(folder?.color ?? null);
  const st = useApp.getState;
  const shared = credentials.filter((c) => c.shared);

  const candidateParents = useMemo(() => {
    return workspace.folders
      .filter((f) => !folder || (f.id !== folder.id && !isDescendant(workspace, f.id, folder.id)))
      .map((f) => ({ id: f.id, path: folderPath(workspace, f.id).join(" / ") }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [workspace, folder]);

  const save = async () => {
    if (!name.trim()) return;
    let ws = st().workspace;
    const patch = { name: name.trim(), defaultCredentialId: credId || null, color };
    if (folder) {
      if (targetParentId !== folder.parentId) {
        ws = moveFolder(ws, folder.id, targetParentId, null);
      }
      await st().saveWorkspace({ ...ws, folders: ws.folders.map((f) => (f.id === folder.id ? { ...f, ...patch } : f)) });
    } else {
      const order = ws.folders.filter((f) => f.parentId === targetParentId).length;
      await st().saveWorkspace({ ...ws, folders: [...ws.folders, { id: uid(), parentId: targetParentId, order, ...patch }] });
      if (targetParentId) st().toggleFolder(targetParentId, true);
    }
    st().closeDialog("folderEditor");
  };

  return (
    <Modal
      title={folder ? `${t("edit")} ${t("folderLabel")}` : t("newFolder")}
      icon={<FolderOpen size={16} className="text-cyan-300" style={color ? { color } : undefined} />}
      onClose={() => st().closeDialog("folderEditor")}
      width="max-w-md"
      footer={
        <>
          <button className="btn" onClick={() => st().closeDialog("folderEditor")}>
            {t("cancel")}
          </button>
          <button className="btn-primary" onClick={save} disabled={!name.trim()}>
            {t("save")}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={t("folderName")}>
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        </Field>
        <Field label={t("parentFolder")}>
          <select className="input" value={targetParentId ?? ""} onChange={(e) => setTargetParentId(e.target.value || null)}>
            <option value="">{t("topLevel")}</option>
            {candidateParents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.path}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("defaultCredFolder")}>
          <select className="input" value={credId} onChange={(e) => setCredId(e.target.value)}>
            <option value="">— {t("topLevel")} —</option>
            {shared.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.username || "no user"})
              </option>
            ))}
          </select>
        </Field>
        <div>
          <span className="label">{t("folderColor")}</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              className={`h-6 w-6 rounded-full border ${color === null ? "border-white ring-2 ring-cyan-400/50" : "border-navy-600"} bg-navy-800 text-[10px] text-slate-400 transition hover:scale-110`}
              onClick={() => setColor(null)}
              title="Default"
            >
              ×
            </button>
            {FOLDER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-6 w-6 rounded-full border-2 transition hover:scale-110 ${color === c ? "border-white ring-2 ring-cyan-400/50 scale-105" : "border-transparent"}`}
                style={{ background: c }}
                aria-label={c}
              />
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
