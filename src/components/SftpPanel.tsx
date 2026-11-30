import { ArrowUp, Download, File, Folder, FolderPlus, Pencil, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "../lib/ipc";
import { useApp } from "../store/useApp";
import type { SftpEntry, Tab } from "../types";
import { Modal } from "./Modal";

function sanitizeName(n: string): string {
  const cleaned = n.trim().replace(/[/\\]/g, "");
  if (cleaned === ".." || cleaned === "." || !cleaned) return "";
  return cleaned;
}

function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${u[i]}`;
}

export function SftpPanel({ tab, embedded = false }: { tab: Tab; embedded?: boolean }) {
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState<SftpEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [promptDialog, setPromptDialog] = useState<{
    title: string;
    value: string;
    action: (val: string) => Promise<unknown>;
  } | null>(null);
  const allTransfers = useApp((s) => s.transfers);
  const transfers = Object.values(allTransfers).filter((t) => t.connId === tab.connId);
  const st = useApp.getState;
  const connId = tab.connId!;

  const load = useCallback(
    async (p: string) => {
      setLoading(true);
      setErr("");
      try {
        const r = await api.sftpList(connId, p);
        setPath(r.path);
        setEntries(r.entries);
        setSel(null);
      } catch (e) {
        setErr(errorMessage(e));
      } finally {
        setLoading(false);
      }
    },
    [connId],
  );

  useEffect(() => {
    void load("");
  }, [load]);

  const parent = path.replace(/\/[^/]+\/?$/, "") || "/";
  const run = async (fn: () => Promise<unknown>, refresh = true) => {
    try {
      await fn();
      if (refresh) await load(path);
    } catch (e) {
      st().toast("error", errorMessage(e));
    }
  };

  const download = (e: SftpEntry) =>
    run(async () => {
      const local = await api.pickSaveFile("Save file as", e.name);
      if (local) await api.sftpDownload(connId, e.path, local);
    }, false);
  const upload = () =>
    run(async () => {
      const local = await api.pickOpenFile("Upload file");
      if (local) await api.sftpUpload(connId, local, path);
    });
  const mkdir = () => {
    setPromptDialog({
      title: "New folder",
      value: "",
      action: async (raw) => {
        const name = sanitizeName(raw);
        if (!name) throw new Error("Invalid folder name");
        await api.sftpMkdir(connId, `${path.replace(/\/$/, "")}/${name}`);
      },
    });
  };
  const rename = (e: SftpEntry) => {
    setPromptDialog({
      title: `Rename ${e.isDir ? "folder" : "file"}`,
      value: e.name,
      action: async (raw) => {
        const name = sanitizeName(raw);
        if (!name) throw new Error("Invalid name");
        if (name !== e.name) await api.sftpRename(connId, e.path, `${path.replace(/\/$/, "")}/${name}`);
      },
    });
  };
  const remove = (e: SftpEntry) =>
    run(async () => {
      if (await api.confirm(`Delete ${e.isDir ? "folder" : "file"} "${e.name}" on the server? This cannot be undone.`)) await api.sftpRemove(connId, e.path, e.isDir);
    });

  return (
    <div
      className={
        embedded
          ? "flex min-h-0 flex-1 w-full flex-col bg-navy-900 text-[12px]"
          : "flex w-[340px] shrink-0 flex-col border-l border-navy-700 bg-navy-900 text-[12px]"
      }
      dir="ltr"
    >
      <div className="flex items-center gap-1 border-b border-navy-700 px-2 py-1.5">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 truncate">
          SFTP · {tab.title}
        </span>
        <button className="icon-btn h-6 w-6" title="Parent folder" onClick={() => load(parent)}>
          <ArrowUp size={13} />
        </button>
        <button className="icon-btn h-6 w-6" title="Refresh" onClick={() => load(path)}>
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
        </button>
        <button className="icon-btn h-6 w-6" title="New folder" onClick={mkdir}>
          <FolderPlus size={13} />
        </button>
        <button className="icon-btn h-6 w-6" title="Upload file here" onClick={upload}>
          <Upload size={13} />
        </button>
        {!embedded && (
          <button className="icon-btn h-6 w-6" title="Close" onClick={() => st().updateTab(tab.id, { sftpOpen: false })}>
            <X size={13} />
          </button>
        )}
      </div>
      <input
        className="input m-2 w-auto font-mono text-[12px]"
        value={path}
        onChange={(e) => setPath(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && load(path)}
        spellCheck={false}
      />
      {err && <div className="mx-2 mb-2 rounded bg-red-500/10 px-2 py-1 text-red-300">{err}</div>}
      <div className="flex-1 overflow-y-auto">
        {entries.map((e) => (
          <div
            key={e.path}
            onClick={() => setSel(e.path)}
            onDoubleClick={() => (e.isDir ? load(e.path) : download(e))}
            className={`group flex cursor-default items-center gap-2 px-2 py-1 ${sel === e.path ? "bg-cyan-500/15" : "hover:bg-navy-800"}`}
          >
            {e.isDir ? <Folder size={13} className="shrink-0 text-cyan-300/80" /> : <File size={13} className="shrink-0 text-slate-400" />}
            <span className="flex-1 truncate text-slate-200">{e.name}</span>
            <span className="font-mono text-[10.5px] text-slate-500 group-hover:hidden">{e.isDir ? e.permissions : fmtSize(e.size)}</span>
            <span className="hidden items-center group-hover:flex">
              {!e.isDir && (
                <button className="icon-btn h-5 w-5" title="Download" onClick={() => download(e)}>
                  <Download size={12} />
                </button>
              )}
              <button className="icon-btn h-5 w-5" title="Rename" onClick={() => rename(e)}>
                <Pencil size={12} />
              </button>
              <button className="icon-btn h-5 w-5 hover:text-red-300" title="Delete" onClick={() => remove(e)}>
                <Trash2 size={12} />
              </button>
            </span>
          </div>
        ))}
        {!entries.length && !loading && !err && <div className="px-3 py-6 text-center text-slate-500">Empty folder</div>}
      </div>
      {transfers.length > 0 && (
        <div className="max-h-40 space-y-1.5 overflow-y-auto border-t border-navy-700 p-2">
          {transfers.slice(-5).map((t) => (
            <div key={t.transferId}>
              <div className="flex justify-between text-[11px]">
                <span className="truncate text-slate-300">
                  {t.direction === "upload" ? "↑" : "↓"} {t.name}
                </span>
                <span className={t.error ? "text-red-300" : t.finished ? "text-emerald-300" : "text-slate-400"}>
                  {t.error ? "failed" : t.finished ? "done" : `${fmtSize(t.done)} / ${fmtSize(t.total)}`}
                </span>
              </div>
              <div className="mt-0.5 h-1 overflow-hidden rounded bg-navy-700">
                <div
                  className={`h-full ${t.error ? "bg-red-500" : "bg-cyan-400"}`}
                  style={{ width: `${t.total ? Math.min(100, (t.done / t.total) * 100) : t.finished ? 100 : 5}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {promptDialog && (
        <Modal
          title={promptDialog.title}
          onClose={() => setPromptDialog(null)}
          width="max-w-sm"
          footer={
            <>
              <button className="btn" onClick={() => setPromptDialog(null)}>
                Cancel
              </button>
              <button
                className="btn-primary"
                onClick={async () => {
                  const action = promptDialog.action;
                  const val = promptDialog.value;
                  setPromptDialog(null);
                  await run(() => action(val));
                }}
              >
                Submit
              </button>
            </>
          }
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const action = promptDialog.action;
              const val = promptDialog.value;
              setPromptDialog(null);
              await run(() => action(val));
            }}
          >
            <input
              className="input font-mono text-[13px]"
              autoFocus
              value={promptDialog.value}
              onChange={(e) => setPromptDialog({ ...promptDialog, value: e.target.value })}
            />
          </form>
        </Modal>
      )}
    </div>
  );
}
