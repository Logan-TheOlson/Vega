/**
 * The on-disk layout: one folder per subject, so notes, dates, tasks and files can be seen, synced and
 * edited outside the app. This file is the pure part (no disk access); the Rust side only reads and writes
 * the text files described here.
 *
 *   vega.json                       index: the format version and the order of the subjects
 *   <Subject>/subject.json          id, name, color
 *   <Subject>/tasks.json            tasks and projects
 *   <Subject>/dates.json            dates (with their repeat rules)
 *   <Subject>/attachments.json      the files and links listed under Files
 *   <Subject>/folders.json          each note folder's id, so a folder keeps its identity when it is renamed or moved
 *   <Subject>/notes/<Folder>/<Title>.md   a note: a small header (id, title, updated), then the text
 *   <Subject>/files/<name>          the attached files themselves
 *   <Subject>/images/<hash>.<ext>   pictures pasted into notes (written and read by the Rust side, not part of the tree)
 *
 * A "tree" is a map from a relative path to its text. A path ending in "/" stands for an empty folder.
 */
import { fromDiskBody, toDiskBody } from './picturelink';
import { joinInk, splitInk } from './ink';
import { CURRENT_VERSION, parseData, type Attachment, type Data, type Folder, type Note, type Subject, type SubjectDate, type Task } from './model';

export type Files = Map<string, string>;

/** The `version` written in the index; older Vega versions refuse it instead of misreading it. */
export const FORMAT = 7;

const INDEX = 'vega.json';
/** The folder where pictures that no note uses are kept (see pictures.rs); no subject can have this name. */
export const UNUSED_DIR = 'Unused images';
const uid = () => crypto.randomUUID();
const json = (x: unknown) => JSON.stringify(x, null, 2) + '\n';

// ---- Names ----

/** A name that is safe to use for a file or folder on any system. */
export function safeName(name: string, fallback: string): string {
  // eslint-disable-next-line no-control-regex
  let s = name.replace(/[\u0000-\u001f\\/:*?"<>|]/g, '_').trim().replace(/^\.+/, '').replace(/[. ]+$/, '').trim();
  if (!s) return fallback;
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) s = `_${s}`;
  const chars = [...s];
  if (chars.length > 80) s = chars.slice(0, 80).join('').trimEnd();
  return s;
}

/** `base`, or `base (2)`, `base (3)` … whichever is not taken yet (case-insensitively); records the choice. */
function unique(base: string, taken: Set<string>, ext = ''): string {
  let name = base;
  for (let n = 2; taken.has((name + ext).toLowerCase()); n++) name = `${base} (${n})`;
  taken.add((name + ext).toLowerCase());
  return name + ext;
}

const matchesBase = (dir: string, base: string) => dir === base || new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(\\d+\\)$`).test(dir);

/**
 * The folder name of each subject. A subject keeps the name it had (`prev`) while that still fits its name,
 * so nothing shuffles when others are added or removed; a renamed subject gets a folder of its new name.
 */
export function assignDirs(subjects: Subject[], prev: Map<string, string>): Map<string, string> {
  const taken = new Set<string>([INDEX, UNUSED_DIR.toLowerCase()]);
  const out = new Map<string, string>();
  for (const s of subjects) {
    const p = prev.get(s.id);
    if (p && matchesBase(p, safeName(s.name, 'Subject')) && !taken.has(p.toLowerCase())) { out.set(s.id, p); taken.add(p.toLowerCase()); }
  }
  for (const s of subjects) if (!out.has(s.id)) out.set(s.id, unique(safeName(s.name, 'Subject'), taken));
  return out;
}

/** The folders to rename on disk to get from `before` to `after` (only subjects present in both). */
export function renamesFor(before: Map<string, string>, after: Map<string, string>): [string, string][] {
  const out: [string, string][] = [];
  for (const [id, to] of after) { const from = before.get(id); if (from && from !== to) out.push([from, to]); }
  return out;
}

/** Applies folder renames to the paths of a tree. */
export function applyRenames(files: Files, renames: [string, string][]): Files {
  if (!renames.length) return files;
  const out: Files = new Map();
  for (const [path, text] of files) {
    const hit = renames.find(([from]) => path.startsWith(`${from}/`));
    out.set(hit ? `${hit[1]}/${path.slice(hit[0].length + 1)}` : path, text);
  }
  return out;
}

// ---- Notes ----

/** A note's file. `depth` is how far below the subject's folder it sits, which the picture links are written relative to. */
const noteText = (n: Note, depth: number) => `---\nid: ${JSON.stringify(n.id)}\ntitle: ${JSON.stringify(n.title)}\nupdated: ${n.updated}\n---\n${joinInk(toDiskBody(n.body, depth), n.ink)}`;

const HEADER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const HEADER_LINES = /^(id|title|updated|tags):/;
/** A header that was copied into the text itself (once as lines, once squashed into a heading by the editor) is never the writer's own words. Only the first header counts. */
const SQUASHED = /^(?:---\r?\n+)?#{1,6} id: "[^"\n]*" title: "[^"\n]*" updated: \d+[ \t]*(?:\r?\n)+(?:---[ \t]*(?:\r?\n)+)?/;
function stripStrayHeaders(text: string): string {
  const first = HEADER.exec(text);
  if (!first || !first[1].split(/\r?\n/).filter((l) => l.trim()).every((l) => HEADER_LINES.test(l))) return text;
  let rest = text.slice(first[0].length);
  for (;;) {
    const again = HEADER.exec(rest);
    const lines = again?.[1].split(/\r?\n/).filter((l) => l.trim());
    if (again && lines!.length && lines!.every((l) => HEADER_LINES.test(l))) rest = rest.slice(again[0].length);
    else if (SQUASHED.test(rest)) rest = rest.replace(SQUASHED, '');
    else break;
  }
  return text.slice(0, first[0].length) + rest;
}

/** Reads a note file. Files from other editors have no header; their name becomes the title. A `tags:` line (from a short-lived earlier build) is ignored; `hadTags` says the file should be written again clean (that, a stray header or a byte-order mark). */
function parseNote(whole: string, stem: string): { id: string | null; title: string; updated: number | null; hadTags: boolean; body: string; raw: string; ink: string } {
  const { text: split, ink } = splitInk(whole.replace(/^\uFEFF/, ''));
  const text = stripStrayHeaders(split);
  const m = HEADER.exec(text);
  const plain = { id: null, title: stem, updated: null, hadTags: false, body: fromDiskBody(text), raw: text, ink };
  if (!m) return plain;
  const lines = m[1].split(/\r?\n/).filter((l) => l.trim());
  // Something else that starts with a rule ("---") is part of the text, not a header.
  if (!lines.length || !lines.every((l) => HEADER_LINES.test(l))) return plain;
  const val = (key: string): unknown => {
    const line = lines.find((l) => l.startsWith(`${key}:`));
    if (line === undefined) return undefined;
    const raw = line.slice(key.length + 1).trim();
    try { return JSON.parse(raw); } catch { return raw; }
  };
  const id = val('id'), title = val('title'), updated = val('updated');
  return {
    id: typeof id === 'string' && id ? id : null,
    title: typeof title === 'string' ? title : stem,
    updated: typeof updated === 'number' && Number.isFinite(updated) ? updated : null,
    hadTags: lines.some((l) => l.startsWith('tags:')) || text !== split || whole.startsWith('\uFEFF'),
    body: fromDiskBody(text.slice(m[0].length)),
    raw: text.slice(m[0].length),
    ink
  };
}

// ---- Data -> files ----

/** Lays everything out as files. `dirs` says which folder each subject lives in (see `assignDirs`). */
export function toTree(data: Data, dirs: Map<string, string>): Files {
  const files: Files = new Map();
  files.set(INDEX, json({ version: FORMAT, subjects: data.subjects.map((s) => ({ id: s.id, dir: dirs.get(s.id) })) }));
  const bySubject = <T extends { subjectId: string | null }>(list: T[], id: string) => list.filter((x) => x.subjectId === id).map((x) => { const { subjectId: _s, ...rest } = x; return rest; });

  for (const s of data.subjects) {
    const d = dirs.get(s.id)!;
    files.set(`${d}/subject.json`, json({ id: s.id, name: s.name, color: s.color, created: s.created }));
    for (const [name, list] of [['tasks', bySubject(data.tasks, s.id)], ['dates', bySubject(data.events, s.id)], ['attachments', bySubject(data.attachments, s.id)]] as const) {
      if (list.length) files.set(`${d}/${name}.json`, json(list));
    }

    // Folders become real folders, named after themselves; clashing names get a number.
    const mine = data.folders.filter((f) => f.subjectId === s.id);
    const path = new Map<string, string>();
    const place = (parentId: string | null, prefix: string) => {
      const taken = new Set<string>();
      const kids = mine.filter((f) => f.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      for (const f of kids) {
        const p = prefix + unique(safeName(f.name, 'Folder'), taken);
        path.set(f.id, p);
        place(f.id, `${p}/`);
      }
    };
    place(null, '');
    const ids = mine.filter((f) => path.has(f.id)).map((f) => ({ id: f.id, path: path.get(f.id)!, created: f.created })).sort((a, b) => a.path.localeCompare(b.path));
    if (ids.length) files.set(`${d}/folders.json`, json(ids));

    const used = new Set<string>(); // folders that hold something
    const taken = new Map<string, Set<string>>(); // note names in use, per folder
    const notes = data.notes.filter((n) => n.subjectId === s.id).sort((a, b) => a.id.localeCompare(b.id));
    for (const n of notes) {
      const dir = n.folderId ? path.get(n.folderId) ?? '' : '';
      const set = taken.get(dir) ?? taken.set(dir, new Set()).get(dir)!;
      files.set(`${d}/notes/${dir ? `${dir}/` : ''}${unique(safeName(n.title, 'Untitled'), set, '.md')}`, noteText(n, 1 + (dir ? dir.split('/').length : 0)));
      for (let p = dir; p; p = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') used.add(p);
    }
    for (const f of mine) {
      const p = path.get(f.id);
      if (p && !used.has(p) && !mine.some((c) => c.parentId === f.id)) files.set(`${d}/notes/${p}/`, '');
    }
  }
  return files;
}

// ---- Files -> data ----

/** Whether a path belongs to the format (anything else in the folder is left alone). */
export function owned(path: string): boolean {
  if (path === INDEX) return true;
  const parts = path.split('/');
  if (parts.length === 2 && /^(subject|tasks|dates|attachments|folders)\.json$/.test(parts[1])) return true;
  return parts.length >= 3 && parts[1] === 'notes' && (path.endsWith('.md') || path.endsWith('/'));
}

function parseList(files: Files, path: string): any[] {
  const text = files.get(path);
  if (text === undefined || !text.trim()) return [];
  let v: unknown;
  try { v = JSON.parse(text); } catch (e) { throw new Error(`${path} is not valid JSON (${e})`); }
  if (!Array.isArray(v)) throw new Error(`${path} should hold a list`);
  return v;
}

/**
 * Reads a tree back into data. `dirs` gives each subject's folder. `adopted` is true when something had to be
 * filled in (a note from another editor gets an id) and the result should be saved.
 */
export function fromTree(files: Files): { data: Data; dirs: Map<string, string>; adopted: boolean } {
  let order: string[] = [];
  const idx = files.get(INDEX);
  if (idx?.trim()) {
    let v: any;
    try { v = JSON.parse(idx); } catch (e) { throw new Error(`${INDEX} is not valid JSON (${e})`); }
    if (v && Array.isArray(v.subjects)) order = v.subjects.map((s: any) => s?.dir).filter((d: unknown): d is string => typeof d === 'string');
  }
  const found = new Set<string>();
  for (const p of files.keys()) { const parts = p.split('/'); if (parts.length === 2 && parts[1] === 'subject.json') found.add(parts[0]); }
  const dirList = [...order.filter((d) => found.has(d)), ...[...found].filter((d) => !order.includes(d)).sort((a, b) => a.localeCompare(b))];

  const subjects: Subject[] = [], tasks: Task[] = [], events: SubjectDate[] = [], attachments: Attachment[] = [], notes: Note[] = [], folders: Folder[] = [];
  const dirs = new Map<string, string>();
  const seen = new Set<string>(); // ids already used by a note
  const seenFolders = new Set<string>(); // ids already used by a folder
  let adopted = false;

  for (const d of dirList) {
    let meta: any;
    try { meta = JSON.parse(files.get(`${d}/subject.json`) ?? ''); } catch (e) { throw new Error(`${d}/subject.json is not valid JSON (${e})`); }
    if (!meta || typeof meta.id !== 'string' || !meta.id) throw new Error(`${d}/subject.json has no id`);
    if (dirs.has(meta.id)) throw new Error(`The folders “${dirs.get(meta.id)}” and “${d}” are the same subject (a copied folder?). Remove one.`);
    dirs.set(meta.id, d);
    subjects.push({ id: meta.id, name: typeof meta.name === 'string' && meta.name ? meta.name : d, color: typeof meta.color === 'string' ? meta.color : '#8ab4ff', created: typeof meta.created === 'number' ? meta.created : 0 });
    const own = <T extends object>(list: any[]) => list.filter((x) => x && typeof x === 'object').map((x) => ({ ...x, subjectId: meta.id }) as T);
    tasks.push(...own<Task>(parseList(files, `${d}/tasks.json`)));
    events.push(...own<SubjectDate>(parseList(files, `${d}/dates.json`)));
    attachments.push(...own<Attachment>(parseList(files, `${d}/attachments.json`)));

    const root = `${d}/notes/`;
    const known = new Map<string, { id: string; created: number }>(); // what folders.json says about each path
    for (const x of parseList(files, `${d}/folders.json`)) {
      if (x && typeof x.id === 'string' && x.id && typeof x.path === 'string' && !known.has(x.path)) known.set(x.path, { id: x.id, created: typeof x.created === 'number' ? x.created : 0 });
    }
    const folderId = new Map<string, string>(); // path -> id
    const folder = (path: string): string | null => {
      if (!path) return null;
      let id = folderId.get(path);
      if (!id) {
        const cut = path.lastIndexOf('/');
        // A folder keeps the id folders.json gave it. A new one (made outside Vega, or before ids were kept) gets
        // the id its path used to stand for, or a fresh one if that is taken, and the result is saved.
        const k = known.get(path);
        id = k && !seenFolders.has(k.id) ? k.id : seenFolders.has(`${meta.id}:${path}`) ? uid() : `${meta.id}:${path}`;
        if (!k || k.id !== id) adopted = true;
        seenFolders.add(id);
        folderId.set(path, id);
        folders.push({ id, name: path.slice(cut + 1), parentId: cut < 0 ? null : folder(path.slice(0, cut)), subjectId: meta.id, created: k?.created ?? 0 });
      }
      return id;
    };
    for (const [p, text] of [...files].filter(([k]) => k.startsWith(root)).sort(([a], [b]) => a.localeCompare(b))) {
      const rel = p.slice(root.length);
      if (rel.endsWith('/')) { folder(rel.slice(0, -1)); continue; }
      if (!rel.endsWith('.md')) continue;
      const cut = rel.lastIndexOf('/');
      const stem = rel.slice(cut + 1, -3);
      const n = parseNote(text, stem);
      let id = n.id;
      if (!id || seen.has(id)) { id = uid(); adopted = true; }
      seen.add(id);
      if (n.updated === null || n.hadTags) adopted = true; // a tags line from an earlier build is written out
      const depth = 1 + (cut < 0 ? 0 : rel.slice(0, cut).split('/').length);
      if (toDiskBody(n.body, depth) !== n.raw) adopted = true; // picture links written some other way are written again
      notes.push({ id, title: n.title, body: n.body, updated: n.updated ?? Date.now(), subjectId: meta.id, folderId: cut < 0 ? null : folder(rel.slice(0, cut)), ...(n.ink && { ink: n.ink }) });
    }
  }
  const data = parseData(JSON.stringify({ version: CURRENT_VERSION, subjects, tasks, notes, folders, events, attachments }));
  return { data, dirs, adopted };
}

// ---- Changes ----

/** What to write and what to remove to turn `prev` (what is on disk) into `next`. */
export function diffTree(prev: Files, next: Files): { writes: [string, string][]; deletes: string[] } {
  const writes: [string, string][] = [];
  for (const [p, text] of next) if (prev.get(p) !== text) writes.push([p, text]);
  const deletes = [...prev.keys()].filter((p) => !next.has(p));
  return { writes, deletes };
}

export function sameTree(a: Files, b: Files): boolean {
  if (a.size !== b.size) return false;
  for (const [p, text] of a) if (b.get(p) !== text) return false;
  return true;
}

/** Gives each attached file a name no other file of its subject has (`a.pdf`, `a (2).pdf`), as they share one folder. */
export function uniqueAttachmentNames(data: Data): void {
  const taken = new Map<string, Set<string>>();
  for (const a of data.attachments) {
    if (a.kind !== 'file') continue;
    const set = taken.get(a.subjectId) ?? taken.set(a.subjectId, new Set()).get(a.subjectId)!;
    const dot = a.name.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [a.name.slice(0, dot), a.name.slice(dot)] : [a.name, ''];
    a.name = unique(stem, set, ext);
  }
}
