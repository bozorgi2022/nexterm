import type { Folder, Session, Workspace } from "../types";

export interface FolderNode {
  folder: Folder;
  folders: FolderNode[];
  sessions: Session[];
  /** Number of matching sessions in this subtree. */
  count: number;
}

export interface Tree {
  folders: FolderNode[];
  sessions: Session[]; // root-level sessions
}

const byOrder = <T extends { order: number; name?: string }>(a: T, b: T) =>
  a.order - b.order || (a.name ?? "").localeCompare(b.name ?? "");

/** Session credential, else the nearest ancestor folder's default credential (mirrors the Rust side). */
export function effectiveCredential(ws: Workspace, s: Session): { id: string | null; fromFolder: Folder | null } {
  if (s.credentialId) return { id: s.credentialId, fromFolder: null };
  let cur = s.folderId;
  for (let guard = 0; cur && guard < 64; guard++) {
    const f = ws.folders.find((x) => x.id === cur);
    if (!f) break;
    if (f.defaultCredentialId) return { id: f.defaultCredentialId, fromFolder: f };
    cur = f.parentId;
  }
  return { id: null, fromFolder: null };
}

/** Most recently connected sessions, newest first. */
export function recentSessions(ws: Workspace, limit = 8): Session[] {
  return ws.sessions
    .filter((s) => (s.lastConnectedAt ?? 0) > 0)
    .sort((a, b) => (b.lastConnectedAt ?? 0) - (a.lastConnectedAt ?? 0))
    .slice(0, limit);
}

export function folderPath(ws: Workspace, folderId: string | null): string[] {
  const out: string[] = [];
  let cur = folderId;
  for (let guard = 0; cur && guard < 64; guard++) {
    const f = ws.folders.find((x) => x.id === cur);
    if (!f) break;
    out.unshift(f.name);
    cur = f.parentId;
  }
  return out;
}

/**
 * Build the folder tree. When `filtered` is true, folders without matching
 * sessions are pruned (used while searching / filtering).
 */
export function buildTree(ws: Workspace, include: (s: Session) => boolean, filtered: boolean): Tree {
  const build = (parentId: string | null, depth: number): FolderNode[] => {
    if (depth > 32) return [];
    return ws.folders
      .filter((f) => f.parentId === parentId)
      .sort(byOrder)
      .map((folder) => {
        const folders = build(folder.id, depth + 1);
        const sessions = ws.sessions.filter((s) => s.folderId === folder.id && include(s)).sort(byOrder);
        const count = sessions.length + folders.reduce((n, f) => n + f.count, 0);
        return { folder, folders, sessions, count };
      })
      .filter((n) => !filtered || n.count > 0);
  };
  const known = new Set(ws.folders.map((f) => f.id));
  return {
    folders: build(null, 0),
    sessions: ws.sessions.filter((s) => (!s.folderId || !known.has(s.folderId)) && include(s)).sort(byOrder),
  };
}

/** Session ids in display order, honoring collapsed folders (for Shift-click ranges / Ctrl+A). */
export function visibleSessionIds(tree: Tree, expanded: Set<string>, forceExpand: boolean): string[] {
  const out: string[] = [];
  const walk = (nodes: FolderNode[]) => {
    for (const n of nodes) {
      if (!forceExpand && !expanded.has(n.folder.id)) continue;
      walk(n.folders);
      out.push(...n.sessions.map((s) => s.id));
    }
  };
  walk(tree.folders);
  out.push(...tree.sessions.map((s) => s.id));
  return out;
}

export function subtreeSessionIds(node: FolderNode): string[] {
  return [...node.folders.flatMap(subtreeSessionIds), ...node.sessions.map((s) => s.id)];
}

export function isDescendant(ws: Workspace, folderId: string, maybeAncestor: string): boolean {
  let cur: string | null = folderId;
  for (let guard = 0; cur && guard < 64; guard++) {
    if (cur === maybeAncestor) return true;
    cur = ws.folders.find((f) => f.id === cur)?.parentId ?? null;
  }
  return false;
}

function renumber<T extends { order: number }>(items: T[]): void {
  items.forEach((x, i) => (x.order = i));
}

/** Move sessions into `folderId`, optionally before `beforeId` (same folder ordering). */
export function moveSessions(ws: Workspace, ids: string[], folderId: string | null, beforeId: string | null): Workspace {
  const next = structuredClone(ws);
  const moving = ids.map((id) => next.sessions.find((s) => s.id === id)).filter((s): s is Session => !!s);
  if (!moving.length) return ws;
  const siblings = next.sessions
    .filter((s) => s.folderId === folderId && !ids.includes(s.id))
    .sort(byOrder);
  let idx = beforeId ? siblings.findIndex((s) => s.id === beforeId) : -1;
  if (idx < 0) idx = siblings.length;
  for (const s of moving) s.folderId = folderId;
  siblings.splice(idx, 0, ...moving);
  renumber(siblings);
  return next;
}

/** Move a folder under `parentId` (null = root), optionally before `beforeId`. Prevents cycles. */
export function moveFolder(ws: Workspace, id: string, parentId: string | null, beforeId: string | null): Workspace {
  if (parentId && isDescendant(ws, parentId, id)) return ws;
  const next = structuredClone(ws);
  const f = next.folders.find((x) => x.id === id);
  if (!f) return ws;
  const siblings = next.folders.filter((x) => x.parentId === parentId && x.id !== id).sort(byOrder);
  let idx = beforeId ? siblings.findIndex((x) => x.id === beforeId) : -1;
  if (idx < 0) idx = siblings.length;
  f.parentId = parentId;
  siblings.splice(idx, 0, f);
  renumber(siblings);
  return next;
}

/** Move a folder one slot up (-1) or down (+1) among its siblings. */
export function shiftFolder(ws: Workspace, id: string, delta: -1 | 1): Workspace {
  const f = ws.folders.find((x) => x.id === id);
  if (!f) return ws;
  const next = structuredClone(ws);
  const siblings = next.folders.filter((x) => x.parentId === f.parentId).sort(byOrder);
  const i = siblings.findIndex((x) => x.id === id);
  const j = i + delta;
  if (j < 0 || j >= siblings.length) return ws;
  [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
  renumber(siblings);
  return next;
}

/** Delete a folder; its sessions and sub-folders move to the parent. */
export function deleteFolder(ws: Workspace, id: string): Workspace {
  const f = ws.folders.find((x) => x.id === id);
  if (!f) return ws;
  const next = structuredClone(ws);
  next.folders = next.folders.filter((x) => x.id !== id);
  for (const c of next.folders) if (c.parentId === id) c.parentId = f.parentId;
  for (const s of next.sessions) if (s.folderId === id) s.folderId = f.parentId;
  return next;
}
