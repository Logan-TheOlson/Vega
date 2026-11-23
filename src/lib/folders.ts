/**
 * Folders for notes. Subjects are the top-level folders (plus "Unfiled" for notes with no subject); inside a subject,
 * folders nest as deep as you like. These are pure functions over the stored lists, so the rules are easy to test:
 * a folder always belongs to the same subject as its parent, and a note to the same subject as its folder.
 */
import type { Folder, Note, Subject } from './model';

/** Where something is moved to: the top of a subject (null = Unfiled), or into a folder. */
export type Target = { kind: 'root'; subjectId: string | null } | { kind: 'folder'; id: string };

export const rootKey = (subjectId: string | null) => `root:${subjectId ?? 'unfiled'}`;

/** Every folder inside `id` (its children, theirs, and so on), not including `id`. */
export function descendantIds(folders: Folder[], id: string): Set<string> {
  const out = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const f of folders) if (f.parentId === cur && !out.has(f.id)) { out.add(f.id); queue.push(f.id); }
  }
  return out;
}

/** The folders from the top down to `id`, for a breadcrumb. */
export function folderPath(folders: Folder[], id: string | null): Folder[] {
  const out: Folder[] = [];
  const seen = new Set<string>();
  for (let f = folders.find((x) => x.id === id); f && !seen.has(f.id); f = folders.find((x) => x.id === f!.parentId)) {
    seen.add(f.id);
    out.unshift(f);
  }
  return out;
}

/** A folder cannot move into itself or anything inside it. */
export function canMoveFolder(folders: Folder[], id: string, target: Target): boolean {
  if (target.kind === 'root') return true;
  return target.id !== id && !descendantIds(folders, id).has(target.id) && folders.some((f) => f.id === target.id);
}

function targetPlace(folders: Folder[], target: Target): { folderId: string | null; subjectId: string | null } | null {
  if (target.kind === 'root') return { folderId: null, subjectId: target.subjectId };
  const f = folders.find((x) => x.id === target.id);
  return f ? { folderId: f.id, subjectId: f.subjectId } : null;
}

/** Moves a note: into a folder (taking its subject) or to the top of a subject. Returns false if nothing changed. */
export function moveNote(note: Note, folders: Folder[], target: Target): boolean {
  const to = targetPlace(folders, target);
  if (!to || (note.folderId === to.folderId && note.subjectId === to.subjectId)) return false;
  note.folderId = to.folderId;
  note.subjectId = to.subjectId;
  return true;
}

/** Moves a folder with everything in it; the subject of the whole subtree (and its notes) follows. */
export function moveFolder(folder: Folder, folders: Folder[], notes: Note[], target: Target): boolean {
  if (!canMoveFolder(folders, folder.id, target)) return false;
  const to = targetPlace(folders, target);
  if (!to || (folder.parentId === to.folderId && folder.subjectId === to.subjectId)) return false;
  folder.parentId = to.folderId;
  const inside = descendantIds(folders, folder.id);
  inside.add(folder.id);
  for (const f of folders) if (inside.has(f.id)) f.subjectId = to.subjectId;
  for (const n of notes) if (n.folderId && inside.has(n.folderId)) n.subjectId = to.subjectId;
  return true;
}

/** What deleting a folder would remove: the folder, every folder inside it, and every note in any of them. */
export function folderContents(folders: Folder[], notes: Note[], id: string): { folders: Folder[]; notes: Note[] } {
  const ids = descendantIds(folders, id);
  ids.add(id);
  return { folders: folders.filter((f) => ids.has(f.id)), notes: notes.filter((n) => n.folderId && ids.has(n.folderId)) };
}

/**
 * Makes loaded data consistent: parents must exist and not loop, a folder takes its top folder's subject,
 * and a note takes its folder's subject (or loses a folder that is gone).
 */
export function normalizeFolders(folders: Folder[], notes: Note[], known: Set<string>): { folders: Folder[]; notes: Note[] } {
  const clean: Folder[] = folders
    .filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string')
    .map((f) => ({
      id: f.id, name: f.name, parentId: typeof f.parentId === 'string' ? f.parentId : null,
      subjectId: typeof f.subjectId === 'string' && known.has(f.subjectId) ? f.subjectId : null,
      created: typeof f.created === 'number' ? f.created : 0
    }));
  const byId = new Map(clean.map((f) => [f.id, f]));
  for (const f of clean) {
    if (f.parentId !== null && (!byId.has(f.parentId) || f.parentId === f.id)) f.parentId = null;
  }
  // break loops: walking up from any folder must reach the top
  for (const f of clean) {
    const seen = new Set<string>([f.id]);
    for (let p = f.parentId ? byId.get(f.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) {
      if (seen.has(p.id)) { f.parentId = null; break; }
      seen.add(p.id);
    }
  }
  const top = (f: Folder): Folder => { let t = f; while (t.parentId) t = byId.get(t.parentId)!; return t; };
  for (const f of clean) f.subjectId = top(f).subjectId;
  const fixed = notes.map((n) => {
    const f = n.folderId ? byId.get(n.folderId) : undefined;
    return f ? { ...n, folderId: f.id, subjectId: f.subjectId } : { ...n, folderId: null };
  });
  return { folders: clean, notes: fixed };
}

// ---------- the rows of the tree ----------

export type Row = {
  key: string;
  kind: 'root' | 'folder' | 'note';
  /** The subject id for a root (null = Unfiled), otherwise the folder or note id. */
  id: string | null;
  depth: number;
  name: string;
  color?: string;
  hasChildren: boolean;
  expanded: boolean;
  /** How many notes are inside (folders and roots). */
  count: number;
};

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/**
 * The visible rows, top to bottom. With `scope` (a subject id) only that subject is shown, without its own row;
 * otherwise every subject gets a row, then Unfiled. Folders come first (A–Z), then notes (newest first).
 */
export function buildRows(
  subjects: Subject[], folders: Folder[], notes: Note[], expanded: Set<string>, scope?: string | null
): Row[] {
  const rows: Row[] = [];
  const countIn = (fs: Folder[], ns: Note[], folder: Folder | null, subjectId: string | null): number => {
    if (folder) {
      const ids = descendantIds(fs, folder.id);
      ids.add(folder.id);
      return ns.filter((n) => n.folderId && ids.has(n.folderId)).length;
    }
    return ns.filter((n) => n.subjectId === subjectId).length;
  };

  const addLevel = (subjectId: string | null, parentId: string | null, depth: number) => {
    const fs = folders.filter((f) => f.subjectId === subjectId && f.parentId === parentId).sort(byName);
    for (const f of fs) {
      const open = expanded.has(f.id);
      const hasKids = folders.some((x) => x.parentId === f.id) || notes.some((n) => n.folderId === f.id);
      rows.push({ key: f.id, kind: 'folder', id: f.id, depth, name: f.name, hasChildren: hasKids, expanded: open, count: countIn(folders, notes, f, subjectId) });
      if (open) addLevel(subjectId, f.id, depth + 1);
    }
    const ns = notes.filter((n) => n.subjectId === subjectId && n.folderId === parentId).sort((a, b) => b.updated - a.updated);
    for (const n of ns) rows.push({ key: n.id, kind: 'note', id: n.id, depth, name: n.title || 'Untitled', hasChildren: false, expanded: false, count: 0 });
  };

  if (scope) {
    addLevel(scope, null, 0);
    return rows;
  }
  const roots: { subjectId: string | null; name: string; color?: string }[] = [
    ...subjects.map((s) => ({ subjectId: s.id as string | null, name: s.name, color: s.color })),
    { subjectId: null, name: 'Unfiled' }
  ];
  for (const r of roots) {
    const key = rootKey(r.subjectId);
    const open = expanded.has(key);
    const hasKids = folders.some((f) => f.subjectId === r.subjectId && f.parentId === null) || notes.some((n) => n.subjectId === r.subjectId && n.folderId === null);
    rows.push({ key, kind: 'root', id: r.subjectId, depth: 0, name: r.name, color: r.color, hasChildren: hasKids, expanded: open, count: countIn(folders, notes, null, r.subjectId) });
    if (open) addLevel(r.subjectId, null, 1);
  }
  return rows;
}
