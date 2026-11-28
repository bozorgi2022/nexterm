import { Archive, ChevronsDownUp, ChevronsUpDown, Check, FolderPlus, Pencil, Play, Plus, Search, TerminalSquare, X } from "lucide-react";
import { useMemo, useRef, type KeyboardEvent } from "react";
import { CATEGORIES, matchesCategory, matchesQuery, matchesStatus, type StatusFilter } from "../../lib/search";
import { buildTree, folderPath, visibleSessionIds } from "../../lib/tree";
import { useT, type Key } from "../../lib/i18n";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import { SessionTree } from "./SessionTree";

export function Sidebar() {
  const workspace = useApp((s) => s.workspace);
  const search = useApp((s) => s.search);
  const category = useApp((s) => s.category);
  const statusFilter = useApp((s) => s.statusFilter);
  const online = useApp((s) => s.online);
  const expanded = useApp((s) => s.expanded);
  const selection = useApp((s) => s.selection);
  const editMode = useApp((s) => s.editMode);
  const searchRef = useRef<HTMLInputElement>(null);
  const st = useApp.getState;
  const t = useT();

  const filtering = search.trim() !== "" || category !== "all" || statusFilter !== "all";
  const tree = useMemo(
    () =>
      buildTree(
        workspace,
        (s) =>
          matchesQuery(s, search, folderPath(workspace, s.folderId)) &&
          matchesCategory(s, category) &&
          matchesStatus(s, statusFilter, online),
        filtering,
      ),
    [workspace, search, category, statusFilter, online, filtering],
  );
  const ordered = useMemo(() => visibleSessionIds(tree, expanded, filtering), [tree, expanded, filtering]);
  const selectedCount = selection.selected.size;
  const allFolderIds = workspace.folders.map((f) => f.id);
  const allExpanded = allFolderIds.length > 0 && allFolderIds.every((id) => expanded.has(id));

  const onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA";
    if (e.key === "Enter" && selectedCount > 0 && (!typing || target === searchRef.current)) {
      e.preventDefault();
      st().openSessions(ordered.filter((id) => selection.selected.has(id)).concat([...selection.selected].filter((id) => !ordered.includes(id))));
    } else if (e.key.toLowerCase() === "a" && (e.ctrlKey || e.metaKey) && !typing) {
      e.preventDefault();
      st().setSelection({ selected: new Set(ordered), anchor: ordered[0] ?? null });
    } else if (e.key === "Escape") {
      if (editMode) st().setEditMode(false);
      else if (search) st().setSearch("");
      else st().setSelection({ selected: new Set(), anchor: null });
    }
  };

  return (
    <aside dir="ltr" tabIndex={-1} onKeyDown={onKeyDown} className="flex h-full w-full flex-col bg-navy-900 outline-none">
      <div className="flex items-center gap-1 border-b border-navy-700 px-3 py-2">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t("sessions")} <span className="text-slate-600">· {workspace.sessions.length}</span>
        </span>
        <button className="icon-btn" title={t("newSession")} onClick={() => st().openDialog("sessionEditor", { session: null, folderId: null })}>
          <Plus size={15} />
        </button>
        <button className="icon-btn" title={t("newFolder")} onClick={() => st().openDialog("folderEditor", { folder: null, parentId: null })}>
          <FolderPlus size={15} />
        </button>
        <button
          className="icon-btn"
          title={allExpanded ? t("collapseAll") : t("expandAll")}
          onClick={() => st().setExpanded(allExpanded ? new Set() : new Set(allFolderIds))}
        >
          {allExpanded ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}
        </button>
        {editMode ? (
          <button className="btn-primary ml-1 px-2 py-1" title="Finish editing (Esc)" onClick={() => st().setEditMode(false)}>
            <Check size={13} /> {t("done")}
          </button>
        ) : (
          <button className="btn ml-1 px-2 py-1" title="Edit mode: drag & drop, reorder" onClick={() => st().setEditMode(true)}>
            <Pencil size={12} /> {t("edit")}
          </button>
        )}
      </div>

      {editMode && (
        <div className="border-b border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-[11px] text-cyan-200">
          {t("editBanner")}
        </div>
      )}

      <div className="space-y-2 border-b border-navy-700 px-3 py-2">
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            ref={searchRef}
            className="input pl-8 pr-7"
            placeholder={t("searchPh")}
            value={search}
            onChange={(e) => st().setSearch(e.target.value)}
            spellCheck={false}
          />
          {search && (
            <button className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200" onClick={() => st().setSearch("")}>
              <X size={13} />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((c) => (
            <span key={c.id} className={`chip ${category === c.id ? "chip-active" : ""}`} onClick={() => st().setCategory(c.id)}>
              {t(`cat_${c.id}` as Key)}
            </span>
          ))}
        </div>
        <div className="flex overflow-hidden rounded-md border border-navy-600 text-[11px]">
          {(["all", "online", "offline"] as StatusFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => st().setStatusFilter(f)}
              className={`flex flex-1 items-center justify-center gap-1.5 py-1 capitalize transition ${
                statusFilter === f ? "bg-navy-700 text-slate-100" : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {f !== "all" && <span className={`h-1.5 w-1.5 rounded-full ${f === "online" ? "bg-emerald-400" : "bg-red-400"}`} />}
              {t(`st_${f}` as Key)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pt-1 [scrollbar-gutter:stable] pr-1">
        {tree.folders.length === 0 && tree.sessions.length === 0 ? (
          <div className="px-4 py-10 text-center text-[12px] text-slate-500">
            {filtering ? t("noMatch") : t("noSessions")}
          </div>
        ) : (
          <SessionTree tree={tree} ordered={ordered} forceExpand={filtering} />
        )}
      </div>

      {selectedCount > 0 ? (
        <div className="flex items-center gap-2 border-t border-navy-700 bg-navy-850 px-3 py-1.5 shadow-lg">
          <span className="flex-1 text-[12px] text-slate-200">
            <span className="font-semibold text-cyan-300">{selectedCount}</span> {t("selected")}
          </span>
          <button className="btn-primary px-2 py-1" onClick={() => st().openSessions([...selection.selected])} title="Connect all selected (Enter)">
            <Play size={12} /> {t("connect")}
          </button>
          <button
            className="icon-btn"
            title={selectedCount > 1 ? `Edit ${selectedCount} selected sessions` : "Edit session"}
            onClick={() => {
              if (selectedCount > 1) {
                st().openDialog("batchSessionEditor", { sessionIds: [...selection.selected] });
              } else {
                const s = workspace.sessions.find((x) => selection.selected.has(x.id));
                if (s) st().openDialog("sessionEditor", { session: s, folderId: s.folderId });
              }
            }}
          >
            <Pencil size={14} />
          </button>
          <button className="icon-btn" title={t("runCmd")} onClick={() => st().openDialog("bulkRun", [...selection.selected])}>
            <TerminalSquare size={14} />
          </button>
          <button className="icon-btn" title={t("backupCfg")} onClick={() => st().openDialog("configBackups", [...selection.selected])}>
            <Archive size={14} />
          </button>
          <button className="icon-btn" title={t("clearSel")} onClick={() => st().setSelection({ selected: new Set(), anchor: null })}>
            <X size={14} />
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between border-t border-navy-700 px-3 py-1.5 text-[10.5px] text-slate-500">
          <span>{t("sidebarFooter")}</span>
          <span className="font-mono text-[10px] text-cyan-400/80">v{APP_VERSION}</span>
        </div>
      )}
    </aside>
  );
}
