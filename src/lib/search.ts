/** Search across everything in Vega: tasks, notes, dates, files, links and subjects. Pure, so it is easy to test. */
import type { Attachment, Note, Subject, SubjectEvent, Task } from './model';
import { hasTag, tagsIn } from './tags';

export type HitKind = 'task' | 'note' | 'date' | 'file' | 'link' | 'subject';
export type Hit = { kind: HitKind; id: string; title: string; detail: string; subjectId: string | null; score: number };
export type Searchable = { subjects: Subject[]; tasks: Task[]; notes: Note[]; events: SubjectEvent[]; attachments: Attachment[] };

/** Lower case, accents folded away, so "Fermi" finds "fermí". */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** What the notes keep as formatting (tags, heading marks, links, images) is not what you search for. */
export function plainText(body: string): string {
  return body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/^[ \t]*(?:#{1,6}|[-*+]|\d+\.|>|- \[[ xX]\])[ \t]+/gm, '')
    .replace(/[*_`~$]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A short piece of `text` around the first match of any term, with "…" where it was cut. */
export function snippet(text: string, terms: string[], width = 90): string {
  const hay = fold(text);
  let at = -1;
  for (const t of terms) { const i = hay.indexOf(t); if (i >= 0 && (at < 0 || i < at)) at = i; }
  if (at < 0 || text.length <= width) return text.length > width ? text.slice(0, width).trimEnd() + '…' : text;
  const start = Math.max(0, at - Math.floor(width / 3));
  const end = Math.min(text.length, start + width);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

type Field = { text: string; weight: number };

/** Every term must appear somewhere; a term in the title counts most, a title that starts with it more still. */
function scoreFields(fields: Field[], terms: string[]): number {
  let total = 0;
  for (const term of terms) {
    let best = 0;
    for (const f of fields) {
      const i = fold(f.text).indexOf(term);
      if (i < 0) continue;
      best = Math.max(best, f.weight * (i === 0 ? 1.5 : 1));
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** `#exam` or `tag:exam` in a search asks for notes with that tag; whatever else is typed narrows them further. */
export function parseQuery(query: string): { terms: string[]; tags: string[] } {
  const terms: string[] = [], tags: string[] = [];
  for (const word of query.trim().split(/\s+/).filter(Boolean)) {
    const m = /^(?:#|tag:)(.+)$/i.exec(word);
    if (m) tags.push(m[1]); else terms.push(fold(word));
  }
  return { terms, tags };
}

/** `tagsOf` lets the caller supply cached tags (see tagindex.ts); by default they are read from the text. */
export function searchAll(d: Searchable, query: string, limit = 40, tagsOf: (n: Note) => string[] = (n) => tagsIn(n.body)): Hit[] {
  const { terms, tags } = parseQuery(query);
  if (tags.length) return searchTags(d, terms, tags, limit, tagsOf);
  if (!terms.length) return [];
  const subjectName = (id: string | null) => d.subjects.find((s) => s.id === id)?.name ?? '';
  const out: Hit[] = [];
  const add = (hit: Omit<Hit, 'score'>, score: number, boost = 0) => { if (score > 0) out.push({ ...hit, score: score + boost }); };

  for (const s of d.subjects) {
    add({ kind: 'subject', id: s.id, title: s.name, detail: 'Subject', subjectId: s.id }, scoreFields([{ text: s.name, weight: 10 }], terms), 1);
  }
  for (const t of d.tasks) {
    const score = scoreFields([{ text: t.title, weight: 10 }, { text: t.description ?? '', weight: 4 }, { text: subjectName(t.subjectId), weight: 2 }], terms);
    add({ kind: 'task', id: t.id, title: t.title || 'Untitled task', detail: [t.done ? 'Done' : t.due ? `Due ${t.due}` : 'Task', subjectName(t.subjectId)].filter(Boolean).join(' · '), subjectId: t.subjectId }, score, t.done ? -3 : 0.5);
  }
  for (const n of d.notes) {
    const body = plainText(n.body);
    const score = scoreFields([{ text: n.title, weight: 10 }, { text: body, weight: 3 }, { text: subjectName(n.subjectId), weight: 2 }], terms);
    const inBody = !terms.every((t) => fold(n.title).includes(t));
    add({ kind: 'note', id: n.id, title: n.title || 'Untitled', detail: inBody ? snippet(body, terms) : [ 'Note', subjectName(n.subjectId)].filter(Boolean).join(' · '), subjectId: n.subjectId }, score);
  }
  for (const e of d.events) {
    add({ kind: 'date', id: e.id, title: e.title, detail: `${e.date}${e.time ? ' ' + e.time : ''} · ${subjectName(e.subjectId)}`, subjectId: e.subjectId },
      scoreFields([{ text: e.title, weight: 10 }, { text: subjectName(e.subjectId), weight: 2 }], terms));
  }
  for (const a of d.attachments) {
    add({ kind: a.kind, id: a.id, title: a.name, detail: `${a.kind === 'link' ? a.url : 'File'} · ${subjectName(a.subjectId)}`, subjectId: a.subjectId },
      scoreFields([{ text: a.name, weight: 10 }, { text: a.kind === 'link' ? a.url : '', weight: 3 }, { text: subjectName(a.subjectId), weight: 2 }], terms));
  }
  return out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}

/** Notes that have every wanted tag (and match the other words, if any), most recently edited first. */
function searchTags(d: Searchable, terms: string[], tags: string[], limit: number, tagsOf: (n: Note) => string[]): Hit[] {
  const subjectName = (id: string | null) => d.subjects.find((s) => s.id === id)?.name ?? '';
  const out: (Hit & { updated: number })[] = [];
  for (const n of d.notes) {
    const have = tagsOf(n);
    if (!tags.every((t) => hasTag(have, t))) continue;
    const body = plainText(n.body);
    const score = terms.length ? scoreFields([{ text: n.title, weight: 10 }, { text: body, weight: 3 }], terms) : 1;
    if (!score) continue;
    out.push({ kind: 'note', id: n.id, title: n.title || 'Untitled', detail: ['Note', subjectName(n.subjectId), have.map((t) => `#${t}`).join(' ')].filter(Boolean).join(' · '), subjectId: n.subjectId, score, updated: n.updated });
  }
  return out.sort((a, b) => b.score - a.score || b.updated - a.updated).slice(0, limit).map(({ updated: _u, ...hit }) => hit);
}
