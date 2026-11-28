import { CheckSquare, FolderOpen, Layers, Server, Tag, User } from "lucide-react";
import { useMemo, useState } from "react";
import { folderPath } from "../../lib/tree";
import { useT } from "../../lib/i18n";
import { useApp } from "../../store/useApp";
import {
  DEVICE_LABELS,
  OS_LABELS,
  SSH_PROFILE_LABELS,
  type DeviceType,
  type OsProfile,
  type Protocol,
  type Session,
  type SshProfile,
} from "../../types";
import { Field, Modal, Toggle } from "../Modal";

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

export function BatchSessionEditor({ sessionIds }: { sessionIds: string[] }) {
  const workspace = useApp((s) => s.workspace);
  const credentials = useApp((s) => s.credentials);
  const st = useApp.getState;

  const targetSessions = useMemo(
    () => workspace.sessions.filter((s) => sessionIds.includes(s.id)),
    [workspace.sessions, sessionIds],
  );

  const folders = useMemo(
    () =>
      workspace.folders
        .map((f) => ({ id: f.id, path: folderPath(workspace, f.id).join(" / ") }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    [workspace],
  );

  const sharedCreds = useMemo(() => credentials.filter((c) => c.shared), [credentials]);

  // Which fields to apply
  const [applyFolder, setApplyFolder] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);

  const [applyDevice, setApplyDevice] = useState(false);
  const [deviceType, setDeviceType] = useState<DeviceType>("linux_server");
  const [osProfile, setOsProfile] = useState<OsProfile>("linux");

  const [applyProtocol, setApplyProtocol] = useState(false);
  const [protocol, setProtocol] = useState<Protocol>("ssh");
  const [port, setPort] = useState<number>(22);

  const [applyUsername, setApplyUsername] = useState(false);
  const [username, setUsername] = useState("");

  const [applyCredential, setApplyCredential] = useState(false);
  const [credentialId, setCredentialId] = useState<string | null>(null);

  const [applySshProfile, setApplySshProfile] = useState(false);
  const [sshProfile, setSshProfile] = useState<SshProfile>("compatible");

  const [applySftp, setApplySftp] = useState(false);
  const [sftpEnabled, setSftpEnabled] = useState(true);

  const [applyAutoEnable, setApplyAutoEnable] = useState(false);
  const [autoEnable, setAutoEnable] = useState(true);

  const [applyKeepalive, setApplyKeepalive] = useState(false);
  const [keepaliveSecs, setKeepaliveSecs] = useState(30);

  const [applyTags, setApplyTags] = useState(false);
  const [tagMode, setTagMode] = useState<"append" | "replace">("append");
  const [tagText, setTagText] = useState("");

  const [applyLocation, setApplyLocation] = useState(false);
  const [role, setRole] = useState("");
  const [floor, setFloor] = useState("");
  const [unit, setUnit] = useState("");

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const handleDeviceChange = (t: DeviceType) => {
    setDeviceType(t);
    setOsProfile(DEFAULT_OS[t]);
    setSshProfile(t === "linux_server" ? "modern" : "compatible");
    setSftpEnabled(t === "linux_server");
  };

  const save = async () => {
    setErr("");
    const anyApplied =
      applyFolder ||
      applyDevice ||
      applyProtocol ||
      applyUsername ||
      applyCredential ||
      applySshProfile ||
      applySftp ||
      applyAutoEnable ||
      applyKeepalive ||
      applyTags ||
      applyLocation;

    if (!anyApplied) {
      return setErr("Please select at least one change to apply.");
    }

    if (applyProtocol && (port < 1 || port > 65535)) {
      return setErr("Port must be between 1 and 65535.");
    }

    setBusy(true);
    try {
      const parsedTags = tagText
        .split(/[,;]/)
        .map((t) => t.trim())
        .filter(Boolean);

      const updated = workspace.sessions.map((s) => {
        if (!sessionIds.includes(s.id)) return s;

        const next: Session = { ...s };

        if (applyFolder) next.folderId = folderId;
        if (applyDevice) {
          next.deviceType = deviceType;
          next.osProfile = osProfile;
        }
        if (applyProtocol) {
          next.protocol = protocol;
          next.port = port;
        }
        if (applyUsername) next.username = username.trim();
        if (applyCredential) {
          next.credentialId = credentialId;
          if (credentialId) {
            const cred = credentials.find((c) => c.id === credentialId);
            if (cred) {
              if (!applyUsername || !username.trim()) {
                if (cred.username) {
                  next.username = cred.username;
                }
              }
              if (cred.hasPrivateKey) {
                next.authMethod = "public_key";
              } else {
                next.authMethod = "password";
              }
            }
          } else {
            next.credentialId = null;
          }
        }
        if (applySshProfile) {
          next.sshProfile = sshProfile;
          next.legacyAlgorithms = sshProfile !== "modern";
        }
        if (applySftp) next.sftpEnabled = sftpEnabled;
        if (applyAutoEnable) next.autoEnable = autoEnable;
        if (applyKeepalive) next.keepaliveSecs = keepaliveSecs;
        if (applyLocation) {
          if (role.trim()) next.role = role.trim();
          if (floor.trim()) next.floor = floor.trim();
          if (unit.trim()) next.unit = unit.trim();
        }
        if (applyTags) {
          if (tagMode === "replace") {
            next.tags = parsedTags;
          } else {
            const combined = new Set([...next.tags, ...parsedTags]);
            next.tags = Array.from(combined);
          }
        }

        return next;
      });

      await st().saveWorkspace({ ...workspace, sessions: updated });
      st().closeDialog("batchSessionEditor");
      st().toast("success", `Updated ${sessionIds.length} sessions`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const t = useT();

  return (
    <Modal
      title={`${t("batchEdit")} — ${sessionIds.length} ${t("selected")}`}
      icon={<Layers size={16} className="text-cyan-300" />}
      onClose={() => st().closeDialog("batchSessionEditor")}
      width="max-w-3xl"
      footer={
        <>
          {err && <span className="mr-auto text-[12px] text-red-300">{err}</span>}
          <button className="btn" onClick={() => st().closeDialog("batchSessionEditor")}>
            {t("cancel")}
          </button>
          <button className="btn-primary" disabled={busy} onClick={save}>
            {busy ? t("loading") : `${t("save")} (${sessionIds.length})`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Selected sessions summary banner */}
        <div className="rounded-lg border border-navy-700 bg-navy-950/60 p-2.5">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Selected Sessions ({targetSessions.length})
          </div>
          <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
            {targetSessions.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-1 rounded bg-navy-800 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                {s.name || s.host}
              </span>
            ))}
          </div>
        </div>

        {/* 1. Folder Move */}
        <div className={`rounded-lg border p-3 transition ${applyFolder ? "border-cyan-500/50 bg-navy-850" : "border-navy-700 bg-navy-900/50"}`}>
          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-200">
            <input
              type="checkbox"
              checked={applyFolder}
              onChange={(e) => setApplyFolder(e.target.checked)}
              className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
            />
            <FolderOpen size={14} className="text-cyan-300" />
            <span>Move to folder</span>
          </label>
          {applyFolder && (
            <div className="mt-2 pl-6">
              <select
                className="input"
                value={folderId ?? ""}
                onChange={(e) => setFolderId(e.target.value ? e.target.value : null)}
              >
                <option value="">(Root / No folder)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.path}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* 2. Device Type & OS Profile */}
        <div className={`rounded-lg border p-3 transition ${applyDevice ? "border-cyan-500/50 bg-navy-850" : "border-navy-700 bg-navy-900/50"}`}>
          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-200">
            <input
              type="checkbox"
              checked={applyDevice}
              onChange={(e) => setApplyDevice(e.target.checked)}
              className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
            />
            <Server size={14} className="text-cyan-300" />
            <span>Change device type & OS profile</span>
          </label>
          {applyDevice && (
            <div className="mt-2 grid grid-cols-2 gap-3 pl-6">
              <Field label="Device Category">
                <select className="input" value={deviceType} onChange={(e) => handleDeviceChange(e.target.value as DeviceType)}>
                  {(Object.keys(DEVICE_LABELS) as DeviceType[]).map((t) => (
                    <option key={t} value={t}>
                      {DEVICE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="OS Profile">
                <select className="input" value={osProfile} onChange={(e) => setOsProfile(e.target.value as OsProfile)}>
                  {(Object.keys(OS_LABELS) as OsProfile[]).map((o) => (
                    <option key={o} value={o}>
                      {OS_LABELS[o]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
        </div>

        {/* 3. Protocol & Port */}
        <div className={`rounded-lg border p-3 transition ${applyProtocol ? "border-cyan-500/50 bg-navy-850" : "border-navy-700 bg-navy-900/50"}`}>
          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-200">
            <input
              type="checkbox"
              checked={applyProtocol}
              onChange={(e) => setApplyProtocol(e.target.checked)}
              className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
            />
            <CheckSquare size={14} className="text-cyan-300" />
            <span>Change protocol & port</span>
          </label>
          {applyProtocol && (
            <div className="mt-2 grid grid-cols-3 gap-3 pl-6">
              <div className="col-span-2">
                <Field label="Protocol">
                  <select
                    className="input"
                    value={protocol}
                    onChange={(e) => {
                      const p = e.target.value as Protocol;
                      setProtocol(p);
                      if (p === "ssh") setPort(22);
                      if (p === "telnet") setPort(23);
                    }}
                  >
                    <option value="ssh">SSH v2</option>
                    <option value="telnet">Telnet</option>
                    <option value="serial">Serial</option>
                  </select>
                </Field>
              </div>
              <div>
                <Field label="Port">
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    className="input"
                    value={port}
                    onChange={(e) => setPort(Number(e.target.value))}
                  />
                </Field>
              </div>
            </div>
          )}
        </div>

        {/* 4. Credentials & Username */}
        <div className={`rounded-lg border p-3 transition ${applyCredential || applyUsername ? "border-cyan-500/50 bg-navy-850" : "border-navy-700 bg-navy-900/50"}`}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={applyCredential}
                  onChange={(e) => setApplyCredential(e.target.checked)}
                  className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
                />
                <User size={14} className="text-cyan-300" />
                <span>Assign credential</span>
              </label>
              {applyCredential && (
                <div className="mt-2 pl-6">
                  <select
                    className="input"
                    value={credentialId ?? ""}
                    onChange={(e) => setCredentialId(e.target.value || null)}
                  >
                    <option value="">(Inherit from folder / None)</option>
                    {sharedCreds.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.username})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={applyUsername}
                  onChange={(e) => setApplyUsername(e.target.checked)}
                  className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
                />
                <span>Set common username</span>
              </label>
              {applyUsername && (
                <div className="mt-2 pl-6">
                  <input
                    type="text"
                    className="input"
                    placeholder="e.g. admin or root"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 5. SSH Compatibility, SFTP, Auto-enable */}
        <div className={`rounded-lg border p-3 transition ${applySshProfile || applySftp || applyAutoEnable || applyKeepalive ? "border-cyan-500/50 bg-navy-850" : "border-navy-700 bg-navy-900/50"}`}>
          <div className="text-[12px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            SSH & Connection Options
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={applySshProfile}
                  onChange={(e) => setApplySshProfile(e.target.checked)}
                  className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
                />
                <span>SSH Profile / Algorithms</span>
              </label>
              {applySshProfile && (
                <div className="mt-2 pl-6">
                  <select
                    className="input text-xs"
                    value={sshProfile}
                    onChange={(e) => setSshProfile(e.target.value as SshProfile)}
                  >
                    {(Object.keys(SSH_PROFILE_LABELS) as SshProfile[]).map((k) => (
                      <option key={k} value={k}>
                        {SSH_PROFILE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={applyKeepalive}
                  onChange={(e) => setApplyKeepalive(e.target.checked)}
                  className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
                />
                <span>Keepalive interval</span>
              </label>
              {applyKeepalive && (
                <div className="mt-2 pl-6 flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={600}
                    className="input w-24"
                    value={keepaliveSecs}
                    onChange={(e) => setKeepaliveSecs(Number(e.target.value))}
                  />
                  <span className="text-xs text-slate-400">seconds (0 = off)</span>
                </div>
              )}
            </div>

            <div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={applySftp}
                  onChange={(e) => setApplySftp(e.target.checked)}
                  className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
                />
                <span>SFTP Tab</span>
              </label>
              {applySftp && (
                <div className="mt-2 pl-6">
                  <Toggle checked={sftpEnabled} onChange={setSftpEnabled} label="Enable SFTP file transfer" />
                </div>
              )}
            </div>

            <div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={applyAutoEnable}
                  onChange={(e) => setApplyAutoEnable(e.target.checked)}
                  className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
                />
                <span>Auto-enable (# prompt)</span>
              </label>
              {applyAutoEnable && (
                <div className="mt-2 pl-6">
                  <Toggle checked={autoEnable} onChange={setAutoEnable} label="Elevate with enable secret" />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 6. Tags */}
        <div className={`rounded-lg border p-3 transition ${applyTags ? "border-cyan-500/50 bg-navy-850" : "border-navy-700 bg-navy-900/50"}`}>
          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-200">
            <input
              type="checkbox"
              checked={applyTags}
              onChange={(e) => setApplyTags(e.target.checked)}
              className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
            />
            <Tag size={14} className="text-cyan-300" />
            <span>Modify tags</span>
          </label>
          {applyTags && (
            <div className="mt-2 pl-6 space-y-2">
              <div className="flex items-center gap-4 text-xs text-slate-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="tagMode"
                    checked={tagMode === "append"}
                    onChange={() => setTagMode("append")}
                  />
                  <span>Add to existing tags</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="tagMode"
                    checked={tagMode === "replace"}
                    onChange={() => setTagMode("replace")}
                  />
                  <span>Replace all tags</span>
                </label>
              </div>
              <input
                type="text"
                className="input"
                placeholder="tag1, tag2, production…"
                value={tagText}
                onChange={(e) => setTagText(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* 7. Location metadata */}
        <div className={`rounded-lg border p-3 transition ${applyLocation ? "border-cyan-500/50 bg-navy-850" : "border-navy-700 bg-navy-900/50"}`}>
          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-200">
            <input
              type="checkbox"
              checked={applyLocation}
              onChange={(e) => setApplyLocation(e.target.checked)}
              className="rounded border-navy-600 bg-navy-950 text-cyan-400 focus:ring-0"
            />
            <span>Set location / Role metadata</span>
          </label>
          {applyLocation && (
            <div className="mt-2 grid grid-cols-3 gap-3 pl-6">
              <Field label="Role">
                <input className="input" placeholder="e.g. Gateway / Spine" value={role} onChange={(e) => setRole(e.target.value)} />
              </Field>
              <Field label="Unit / Rack">
                <input className="input" placeholder="e.g. Rack 04" value={unit} onChange={(e) => setUnit(e.target.value)} />
              </Field>
              <Field label="Floor / Room">
                <input className="input" placeholder="e.g. DataCenter 2" value={floor} onChange={(e) => setFloor(e.target.value)} />
              </Field>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
