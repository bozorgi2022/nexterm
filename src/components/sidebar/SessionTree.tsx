import {
  Activity,
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronRight,
  Copy,
  Folder as FolderIcon,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GripVertical,
  KeyRound,
  MinusSquare,
  Pencil,
  Play,
  Plus,
  Square,
  SquareCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useEffect, useState, type DragEvent, type MouseEvent } from "react";
import { api } from "../../lib/ipc";
import { sessionLabel } from "../../lib/search";
import { clickSelect, toggleGroup } from "../../lib/selection";
import { deleteFolder, folderPath, isDescendant, moveFolder, moveSessions, shiftFolder, subtreeSessionIds, type FolderNode, type Tree } from "../../lib/tree";
import { uid, useApp } from "../../store/useApp";
import type { Folder, Session } from "../../types";
import { ContextMenu, type MenuItem } from "../ContextMenu";
import { DeviceIcon, StatusDot, type DotState } from "../DeviceIcon";
import { OsIcon } from "../OsIcon";
import { Field, Modal } from "../Modal";

const MIME = "application/x-pulseterm";
type DragPayload = { type: "sessions"; ids: string[] } | { type: "folder"; id: string };

function readDrag(e: DragEvent): DragPayload | null {
  try {
    return JSON.parse(e.dataTransfer.getData(MIME)) as DragPayload;
  } catch {
    return null;
  }
}

export function useSessionState() {
  const tabs = useApp((s) => s.tabs);
  const online = useApp((s) => s.online);
  return (s: Session): DotState => {
    const mine = tabs.filter((t) => t.sessionId === s.id);
    if (mine.some((t) => t.status === "connected")) return "connected";
    if (mine.some((t) => t.status === "connecting" || t.status === "authenticating")) return "connecting";
    if (mine.some((t) => t.status === "error")) return "error";
    if (online[s.id] === true) return "online";
    if (online[s.id] === false) return "offline";
    return "unknown";
  };
}

export function SessionTree({ tree, ordered, forceExpand }: { tree: Tree; ordered: string[]; forceExpand: boolean }) {
  const [menu, setMenu] = useState<{ x: number; y: number; items: (MenuItem | "sep")[] } | null>(null);
  const [movingFolder, setMovingFolder] = useState<Folder | null>(null);
  const [connectAsSession, setConnectAsSession] = useState<Session | null>(null);
  const [renamingSession, setRenamingSession] = useState<Session | null>(null);
  const [pingSession, setPingSession] = useState<Session | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const editMode = useApp((s) => s.editMode);
  const stateOf = useSessionState();

  const dropOnRoot = (e: DragEvent) => {
    e.preventDefault();
    setDropTarget(null);
    const p = readDrag(e);
    const st = useApp.getState();
    if (p?.type === "sessions") void st.saveWorkspace(moveSessions(st.workspace, p.ids, null, null));
    if (p?.type === "folder") void st.saveWorkspace(moveFolder(st.workspace, p.id, null, null));
  };

  return (
    <div className="select-none pb-6 text-[13px]">
      {tree.folders.map((n) => (
        <FolderRow
          key={n.folder.id}
          node={n}
          depth={0}
          ordered={ordered}
          forceExpand={forceExpand}
          setMenu={setMenu}
          setMovingFolder={setMovingFolder}
          setConnectAsSession={setConnectAsSession}
          setRenamingSession={setRenamingSession}
          setPingSession={setPingSession}
          stateOf={stateOf}
          dropTarget={dropTarget}
          setDropTarget={setDropTarget}
        />
      ))}
      {tree.sessions.map((s) => (
        <SessionRow
          key={s.id}
          s={s}
          depth={0}
          ordered={ordered}
          setMenu={setMenu}
          setMovingFolder={setMovingFolder}
          setConnectAsSession={setConnectAsSession}
          setRenamingSession={setRenamingSession}
          setPingSession={setPingSession}
          stateOf={stateOf}
          dropTarget={dropTarget}
          setDropTarget={setDropTarget}
        />
      ))}
      {editMode && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDropTarget("__root__");
          }}
          onDragLeave={() => setDropTarget(null)}
          onDrop={dropOnRoot}
          className={`mx-2 mt-2 rounded-md border border-dashed px-2 py-3 text-center text-[11px] ${
            dropTarget === "__root__" ? "border-cyan-400 bg-cyan-500/10 text-cyan-200" : "border-navy-600 text-slate-500"
          }`}
        >
          Drop here to move to the top level
        </div>
      )}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {movingFolder && <MoveFolderModal folder={movingFolder} onClose={() => setMovingFolder(null)} />}
      {connectAsSession && <ConnectAsModal session={connectAsSession} onClose={() => setConnectAsSession(null)} />}
      {renamingSession && <RenameSessionModal session={renamingSession} onClose={() => setRenamingSession(null)} />}
      {pingSession && <PingModal session={pingSession} onClose={() => setPingSession(null)} />}
    </div>
  );
}

function MoveFolderModal({ folder, onClose }: { folder: Folder; onClose: () => void }) {
  const workspace = useApp((s) => s.workspace);
  const st = useApp.getState;
  const [targetId, setTargetId] = useState<string | null>(folder.parentId);

  const eligible = workspace.folders
    .filter((f) => f.id !== folder.id && !isDescendant(workspace, f.id, folder.id))
    .map((f) => ({ id: f.id, path: folderPath(workspace, f.id).join(" / ") }))
    .sort((a, b) => a.path.localeCompare(b.path));

  const onMove = async () => {
    const ws = st().workspace;
    await st().saveWorkspace(moveFolder(ws, folder.id, targetId, null));
    if (targetId) st().toggleFolder(targetId, true);
    onClose();
    st().toast("success", `Moved folder "${folder.name}"`);
  };

  return (
    <Modal
      title={`Move folder — ${folder.name}`}
      icon={<FolderInput size={16} className="text-cyan-400" />}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={onMove}>
            Move
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Destination location" hint="Choose destination parent folder or root level.">
          <select className="input" value={targetId ?? ""} onChange={(e) => setTargetId(e.target.value || null)}>
            <option value="">(Root / Top level)</option>
            {eligible.map((f) => (
              <option key={f.id} value={f.id}>
                {f.path}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Modal>
  );
}

function ConnectAsModal({ session, onClose }: { session: Session; onClose: () => void }) {
  const [username, setUsername] = useState(session.username || "");
  const st = useApp.getState;

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const u = username.trim();
    if (!u) return;
    st().openSessions([session.id], undefined, u);
    onClose();
  };

  return (
    <Modal
      title={`اتصال با نام کاربری (Connect As) — ${session.name || session.host}`}
      icon={<UserCheck size={16} className="text-cyan-400" />}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            انصراف
          </button>
          <button type="button" className="btn-primary" onClick={() => handleSubmit()}>
            اتصال
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="نام کاربری (Username)" hint="نام کاربری که می‌خواهید برای ورود به این سشن استفاده شود را وارد کنید.">
          <input
            type="text"
            className="input font-mono"
            autoFocus
            placeholder="مثال: admin, root, ali, ..."
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

function RenameSessionModal({ session, onClose }: { session: Session; onClose: () => void }) {
  const [name, setName] = useState(session.name);
  const st = useApp.getState;

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const ws = st().workspace;
    await st().saveWorkspace({
      ...ws,
      sessions: ws.sessions.map((x) => (x.id === session.id ? { ...x, name: trimmed } : x)),
    });
    // Update any open tab titles for this session
    st().tabs.filter((t) => t.sessionId === session.id).forEach((t) => {
      st().updateTab(t.id, { title: trimmed });
    });
    onClose();
    st().toast("success", `نام سشن به "${trimmed}" تغییر یافت`);
  };

  return (
    <Modal
      title={`تغییر نام سشن (Rename) — ${session.name || session.host}`}
      icon={<Pencil size={16} className="text-cyan-400" />}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            انصراف
          </button>
          <button type="button" className="btn-primary" onClick={() => handleSave()}>
            ذخیره
          </button>
        </>
      }
    >
      <form onSubmit={handleSave} className="space-y-4">
        <Field label="نام سشن (Session Name)">
          <input
            type="text"
            className="input font-mono"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

function PingModal({ session, onClose }: { session: Session; onClose: () => void }) {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<{ success: boolean; output: string } | null>(null);

  const runPing = async () => {
    setLoading(true);
    try {
      const res = await api.pingHost(session.host);
      setResult(res);
    } catch (err: any) {
      setResult({ success: false, output: err?.message || String(err) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runPing();
  }, [session.host]);

  return (
    <Modal
      title={
        <div className="flex items-center gap-2">
          <span>پینگ (Ping) — {session.name} ({session.host})</span>
          {result && (
            <span
              className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                result.success
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "bg-red-500/20 text-red-300 border border-red-500/40"
              }`}
            >
              {result.success ? "Online / پاسخ دریافت شد" : "Failed / ناموفق"}
            </span>
          )}
        </div>
      }
      icon={<Activity size={16} className="text-cyan-400" />}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <button type="button" className="btn" onClick={runPing} disabled={loading}>
            {loading ? "در حال پینگ..." : "پینگ مجدد (Ping Again)"}
          </button>
          <button type="button" className="btn-primary" onClick={onClose}>
            بستن
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {loading && !result && (
          <div className="flex items-center justify-center py-8 text-slate-400 gap-2 font-mono text-xs">
            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
            در حال ارسال درخواست‌های Ping به {session.host}...
          </div>
        )}
        {result && (
          <div className="rounded-lg border border-navy-700 bg-navy-950 p-3 font-mono text-[12px] leading-relaxed text-slate-200 overflow-x-auto whitespace-pre-wrap selection:bg-cyan-500/30">
            {result.output}
          </div>
        )}
      </div>
    </Modal>
  );
}

interface RowCommon {
  depth: number;
  ordered: string[];
  setMenu: (m: { x: number; y: number; items: (MenuItem | "sep")[] } | null) => void;
  setMovingFolder: (f: Folder | null) => void;
  setConnectAsSession: (s: Session | null) => void;
  setRenamingSession: (s: Session | null) => void;
  setPingSession: (s: Session | null) => void;
  stateOf: (s: Session) => DotState;
  dropTarget: string | null;
  setDropTarget: (id: string | null) => void;
}

function FolderRow({ node, forceExpand, ...c }: RowCommon & { node: FolderNode; forceExpand: boolean }) {
  const expanded = useApp((s) => s.expanded);
  const editMode = useApp((s) => s.editMode);
  const selection = useApp((s) => s.selection);
  const open = forceExpand || expanded.has(node.folder.id);
  const ids = subtreeSessionIds(node);
  const selectedCount = ids.filter((id) => selection.selected.has(id)).length;
  const allSelected = ids.length > 0 && selectedCount === ids.length;
  const someSelected = ids.length > 0 && selectedCount > 0 && !allSelected;
  const pad = 6 + c.depth * 14;
  const isDrop = c.dropTarget === node.folder.id;

  const st = () => useApp.getState();
  const selectAll = (e: MouseEvent) => {
    e.stopPropagation();
    st().setSelection(toggleGroup(st().selection, ids));
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    c.setDropTarget(null);
    const p = readDrag(e);
    const ws = st().workspace;
    if (p?.type === "sessions") void st().saveWorkspace(moveSessions(ws, p.ids, node.folder.id, null));
    if (p?.type === "folder" && p.id !== node.folder.id) void st().saveWorkspace(moveFolder(ws, p.id, node.folder.id, null));
    st().toggleFolder(node.folder.id, true);
  };

  const menuItems = (): (MenuItem | "sep")[] => [
    { label: `Connect all (${ids.length})`, icon: <Play size={13} />, onClick: () => st().openSessions(ids), disabled: !ids.length },
    { label: allSelected ? "Deselect all in folder" : "Select all in folder", icon: <CheckSquare size={13} />, onClick: () => st().setSelection(toggleGroup(st().selection, ids)) },
    ...(ids.length > 0
      ? [
          {
            label: `Edit all in folder (${ids.length})…`,
            icon: <Pencil size={13} />,
            onClick: () => st().openDialog("batchSessionEditor", { sessionIds: ids }),
          },
        ]
      : []),
    "sep",
    { label: "New session here", icon: <Plus size={13} />, onClick: () => st().openDialog("sessionEditor", { session: null, folderId: node.folder.id }) },
    { label: "New sub-folder", icon: <FolderPlus size={13} />, onClick: () => st().openDialog("folderEditor", { folder: null, parentId: node.folder.id }) },
    { label: "Rename / Edit", icon: <Pencil size={13} />, onClick: () => st().openDialog("folderEditor", { folder: node.folder, parentId: node.folder.parentId }) },
    { label: "Move to folder…", icon: <FolderInput size={13} />, onClick: () => c.setMovingFolder(node.folder) },
    { label: "Move up", icon: <ArrowUp size={13} />, onClick: () => void st().saveWorkspace(shiftFolder(st().workspace, node.folder.id, -1)) },
    { label: "Move down", icon: <ArrowDown size={13} />, onClick: () => void st().saveWorkspace(shiftFolder(st().workspace, node.folder.id, 1)) },
    "sep",
    {
      label: "Delete folder (keep sessions)",
      icon: <Trash2 size={13} />,
      danger: true,
      onClick: async () => {
        if (await api.confirm(`Delete folder "${node.folder.name}"? Its sessions move to the parent folder.`)) {
          await st().saveWorkspace(deleteFolder(st().workspace, node.folder.id));
        }
      },
    },
  ];

  return (
    <div>
      <div
        draggable={editMode}
        onDragStart={(e) => {
          e.dataTransfer.setData(MIME, JSON.stringify({ type: "folder", id: node.folder.id } satisfies DragPayload));
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragOver={(e) => {
          if (!editMode) return;
          e.preventDefault();
          c.setDropTarget(node.folder.id);
        }}
        onDragLeave={() => c.dropTarget === node.folder.id && c.setDropTarget(null)}
        onDrop={editMode ? onDrop : undefined}
        onClick={() => !forceExpand && st().toggleFolder(node.folder.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          c.setMenu({ x: e.clientX, y: e.clientY, items: menuItems() });
        }}
        style={{ paddingLeft: pad }}
        className={`group flex h-7 cursor-pointer items-center gap-1.5 pr-3 transition ${
          isDrop ? "bg-cyan-500/15 ring-1 ring-inset ring-cyan-400/60" : "hover:bg-navy-800"
        }`}
      >
        {editMode && <GripVertical size={12} className="shrink-0 cursor-grab text-slate-600" />}
        <ChevronRight size={13} className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-90" : ""}`} />
        {open ? (
          <FolderOpen size={14} className="shrink-0 text-cyan-300/80" style={node.folder.color ? { color: node.folder.color } : undefined} />
        ) : (
          <FolderIcon size={14} className="shrink-0 text-cyan-300/60" style={node.folder.color ? { color: node.folder.color } : undefined} />
        )}
        <span className="flex-1 truncate font-medium text-slate-200">{node.folder.name}</span>
        {node.folder.defaultCredentialId && (
          <span title="Default credential for this folder">
            <KeyRound size={11} className="shrink-0 text-amber-300/70" />
          </span>
        )}
        {editMode && (
          <span className="flex items-center">
            <button className="icon-btn h-5 w-5" title="Move up" onClick={(e) => (e.stopPropagation(), void st().saveWorkspace(shiftFolder(st().workspace, node.folder.id, -1)))}>
              <ArrowUp size={12} />
            </button>
            <button className="icon-btn h-5 w-5" title="Move down" onClick={(e) => (e.stopPropagation(), void st().saveWorkspace(shiftFolder(st().workspace, node.folder.id, 1)))}>
              <ArrowDown size={12} />
            </button>
          </span>
        )}
        <button
          type="button"
          className={`flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-mono transition border shrink-0 ${
            allSelected
              ? "border-cyan-400/80 bg-cyan-500/20 text-cyan-200 shadow-sm"
              : someSelected
              ? "border-cyan-400/50 bg-cyan-500/10 text-cyan-300"
              : "border-navy-700 bg-navy-850 text-slate-400 hover:border-cyan-500/50 hover:bg-navy-800 hover:text-slate-200"
          }`}
          onClick={selectAll}
          title={allSelected ? "Deselect folder" : "Select all in folder"}
          aria-label="Select folder items"
        >
          {allSelected ? (
            <SquareCheck size={11} className="text-cyan-300 shrink-0" />
          ) : someSelected ? (
            <MinusSquare size={11} className="text-cyan-400 shrink-0" />
          ) : (
            <Square size={11} className="shrink-0 text-slate-500 group-hover:text-slate-400" />
          )}
          <span className="font-semibold">{node.count}</span>
        </button>
      </div>
      {open && (
        <div>
          {node.folders.map((n) => (
            <FolderRow key={n.folder.id} node={n} forceExpand={forceExpand} {...c} depth={c.depth + 1} />
          ))}
          {node.sessions.map((s) => (
            <SessionRow key={s.id} s={s} {...c} depth={c.depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function SessionRow({ s, ...c }: RowCommon & { s: Session }) {
  const selected = useApp((st) => st.selection?.selected?.has(s.id) ?? false);
  const editMode = useApp((st) => st.editMode);
  const detectedOs = useApp((st) => st.detectedOs?.[s.id]);
  const activeCount = useApp((st) => (st.tabs || []).reduce((n, t) => n + (t.sessionId === s.id && t.status === "connected" ? 1 : 0), 0));
  const st = () => useApp.getState();
  const pad = 10 + c.depth * 14;
  const state = c.stateOf(s);
  const isDrop = c.dropTarget === s.id;

  const select = (e: MouseEvent, toggle = false) => {
    st().setSelection(clickSelect(st().selection, s.id, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, toggle }, c.ordered));
  };

  const menuItems = (): (MenuItem | "sep")[] => {
    const sel = st().selection.selected;
    const many = sel.has(s.id) && sel.size > 1 ? [...sel] : null;
    return [
      { label: many ? `Connect ${many.length} selected` : "Connect", icon: <Play size={13} />, hint: "Enter", onClick: () => st().openSessions(many ?? [s.id]) },
      {
        label: "Connect As… / اتصال با نام کاربری",
        icon: <UserCheck size={13} />,
        onClick: () => c.setConnectAsSession(s),
      },
      "sep",
      {
        label: "Rename / تغییر نام",
        icon: <Pencil size={13} />,
        onClick: () => c.setRenamingSession(s),
      },
      {
        label: "Ping / پینگ",
        icon: <Activity size={13} />,
        onClick: () => c.setPingSession(s),
      },
      "sep",
      {
        label: many ? `Edit ${many.length} selected…` : "Edit…",
        icon: <Pencil size={13} />,
        onClick: () => {
          if (many) {
            st().openDialog("batchSessionEditor", { sessionIds: many });
          } else {
            st().openDialog("sessionEditor", { session: s, folderId: s.folderId });
          }
        },
      },
      {
        label: "Duplicate",
        icon: <Copy size={13} />,
        onClick: () => {
          const ws = st().workspace;
          const order = Math.max(0, ...ws.sessions.map((x) => x.order)) + 1; // Rust side stores i64
          const copy: Session = { ...structuredClone(s), id: uid(), name: `${s.name} (copy)`, order };
          void st().saveWorkspace({ ...ws, sessions: [...ws.sessions, copy] });
        },
      },
      "sep",
      {
        label: many ? `Delete ${many.length} sessions` : "Delete",
        icon: <Trash2 size={13} />,
        danger: true,
        onClick: async () => {
          const ids = many ?? [s.id];
          if (!(await api.confirm(`Delete ${ids.length === 1 ? `"${s.name || s.host}"` : `${ids.length} sessions`}?`))) return;
          const ws = st().workspace;
          await st().saveWorkspace({
            ...ws,
            sessions: ws.sessions.filter((x) => !ids.includes(x.id)).map((x) => (x.jumpHostId && ids.includes(x.jumpHostId) ? { ...x, jumpHostId: null } : x)),
          });
          st().setSelection({ selected: new Set(), anchor: null });
        },
      },
    ];
  };

  return (
    <div
      draggable={editMode}
      onDragStart={(e) => {
        const sel = st().selection.selected;
        const ids = sel.has(s.id) ? [...sel] : [s.id];
        e.dataTransfer.setData(MIME, JSON.stringify({ type: "sessions", ids } satisfies DragPayload));
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        if (!editMode) return;
        e.preventDefault();
        c.setDropTarget(s.id);
      }}
      onDragLeave={() => c.dropTarget === s.id && c.setDropTarget(null)}
      onDrop={(e) => {
        if (!editMode) return;
        e.preventDefault();
        e.stopPropagation();
        c.setDropTarget(null);
        const p = readDrag(e);
        if (p?.type === "sessions" && !p.ids.includes(s.id)) void st().saveWorkspace(moveSessions(st().workspace, p.ids, s.folderId, s.id));
      }}
      onClick={(e) => select(e)}
      onDoubleClick={() => st().openSessions([s.id])}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!st().selection.selected.has(s.id)) select(e);
        c.setMenu({ x: e.clientX, y: e.clientY, items: menuItems() });
      }}
      title={`${s.name} — ${s.protocol.toUpperCase()} ${s.username ? s.username + "@" : ""}${s.host}:${s.port}`}
      style={{ paddingLeft: pad }}
      className={`group flex h-7 cursor-default items-center gap-2 pr-3 transition ${
        isDrop ? "border-t-2 border-cyan-400" : ""
      } ${selected ? "bg-cyan-500/15 text-slate-100 font-medium" : "hover:bg-navy-800"}`}
    >
      {editMode && <GripVertical size={12} className="shrink-0 cursor-grab text-slate-600" />}
      <button
        className={`shrink-0 ${selected ? "text-cyan-300" : "text-slate-600 group-hover:text-slate-400"}`}
        onClick={(e) => {
          e.stopPropagation();
          select(e, true);
        }}
        aria-label="Select"
      >
        {selected ? <SquareCheck size={13} /> : <Square size={13} />}
      </button>
      <DeviceIcon type={s.deviceType} telnet={s.protocol === "telnet"} />
      <OsIcon os={detectedOs || s.osProfile || (s.deviceType === "linux_server" ? "linux" : "generic")} size={12} />
      <span className="flex-1 truncate font-mono text-[12.5px] text-slate-200" dir="ltr">
        {s.name || sessionLabel(s)}
      </span>
      {activeCount > 0 ? (
        <div
          className="flex items-center gap-1 shrink-0"
          title={`${activeCount} سشن متصل (${activeCount} active session${activeCount > 1 ? "s" : ""})`}
        >
          {Array.from({ length: Math.min(activeCount, 4) }).map((_, i) => (
            <span
              key={i}
              className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-emerald-400/40 shadow-[0_0_8px_rgba(52,211,153,0.9)] animate-pulse"
            />
          ))}
          {activeCount > 4 && (
            <span className="text-[10px] font-mono font-bold text-emerald-400">+{activeCount - 4}</span>
          )}
        </div>
      ) : (
        <StatusDot state={state} title={state} />
      )}
    </div>
  );
}
