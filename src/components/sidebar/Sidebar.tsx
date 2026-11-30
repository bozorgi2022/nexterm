import {
  Archive,
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  Factory,
  FolderPlus,
  Layers,
  Network,
  Pencil,
  Play,
  Plus,
  Search,
  Server,
  Shield,
  Split,
  TerminalSquare,
  Waypoints,
  X,
} from "lucide-react";
import { useMemo, useRef, type KeyboardEvent } from "react";
import { CATEGORIES, matchesCategory, matchesQuery, matchesStatus, type Category, type StatusFilter } from "../../lib/search";
import { buildTree, folderPath, visibleSessionIds } from "../../lib/tree";
import { useT, type Key } from "../../lib/i18n";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import { SessionTree } from "./SessionTree";

const CATEGORY_META: Record<
  Category,
  { Icon: typeof Server; activeBg: string; activeText: string; activeBorder: string; iconColor: string }
> = {
  all: {
    Icon: Layers,
    activeBg: "bg-cyan-500/20 shadow-cyan-500/10",
    activeText: "text-slate-100 font-semibold",
    activeBorder: "border-cyan-400/60 ring-1 ring-cyan-400/30",
    iconColor: "text-cyan-400",
  },
  linux: {
    Icon: Server,
    activeBg: "bg-emerald-500/20 shadow-emerald-500/10",
    activeText: "text-slate-100 font-semibold",
    activeBorder: "border-emerald-400/60 ring-1 ring-emerald-400/30",
    iconColor: "text-emerald-500",
  },
  core: {
    Icon: Waypoints,
    activeBg: "bg-fuchsia-500/20 shadow-fuchsia-500/10",
    activeText: "text-slate-100 font-semibold",
    activeBorder: "border-fuchsia-400/60 ring-1 ring-fuchsia-400/30",
    iconColor: "text-fuchsia-500",
  },
  distribution: {
    Icon: Split,
    activeBg: "bg-violet-500/20 shadow-violet-500/10",
    activeText: "text-slate-100 font-semibold",
    activeBorder: "border-violet-400/60 ring-1 ring-violet-400/30",
    iconColor: "text-violet-500",
  },
  access: {
    Icon: Network,
    activeBg: "bg-sky-500/20 shadow-sky-500/10",
    activeText: "text-slate-100 font-semibold",
    activeBorder: "border-sky-400/60 ring-1 ring-sky-400/30",
    iconColor: "text-sky-500",
  },
  industrial: {
    Icon: Factory,
    activeBg: "bg-amber-500/20 shadow-amber-500/10",
    activeText: "text-slate-100 font-semibold",
    activeBorder: "border-amber-400/60 ring-1 ring-amber-400/30",
    iconColor: "text-amber-500",
  },
  router: {
    Icon: Shield,
    activeBg: "bg-rose-500/20 shadow-rose-500/10",
    activeText: "text-slate-100 font-semibold",
    activeBorder: "border-rose-400/60 ring-1 ring-rose-400/30",
    iconColor: "text-rose-500",
  },
};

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

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: workspace.sessions.length };
    for (const c of CATEGORIES) {
      if (c.id === "all") continue;
      counts[c.id] = workspace.sessions.filter((s) => c.types.includes(s.deviceType)).length;
    }
    return counts;
  }, [workspace.sessions]);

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
        <div className="flex flex-wrap gap-1.5 py-0.5">
          {CATEGORIES.map((c) => {
            const meta = CATEGORY_META[c.id];
            const Icon = meta.Icon;
            const active = category === c.id;
            const count = categoryCounts[c.id] ?? 0;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => st().setCategory(c.id)}
                className={`group flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition-all duration-150 select-none shadow-sm cursor-pointer ${
                  active
                    ? `${meta.activeBg} ${meta.activeText} ${meta.activeBorder}`
                    : "border-navy-700/80 bg-navy-900/60 text-slate-400 hover:border-navy-500 hover:bg-navy-850 hover:text-slate-200"
                }`}
                title={`${t(`cat_${c.id}` as Key)} (${count})`}
              >
                <Icon
                  size={12}
                  className={`shrink-0 transition-transform duration-150 group-hover:scale-110 ${
                    active ? meta.iconColor : "text-slate-500 group-hover:text-slate-300"
                  }`}
                />
                <span className="truncate">{t(`cat_${c.id}` as Key)}</span>
                {count > 0 && (
                  <span
                    className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[9.5px] font-mono leading-none transition-colors ${
                      active ? "bg-accent text-[rgb(var(--pt-btn-primary-text))] font-bold" : "bg-navy-800 text-slate-500 group-hover:text-slate-300"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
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
