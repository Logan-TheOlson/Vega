export type Subject = { id: string; name: string; color: string; created: number };
export type Task = { id: string; title: string; due: string | null; done: boolean; created: number; subjectId: string | null; description: string };
export type Note = { id: string; title: string; body: string; updated: number };
export type Data = { version: number; subjects: Subject[]; tasks: Task[]; notes: Note[] };

/** Bump when the stored shape changes, and add a step to `migrations`. */
export const CURRENT_VERSION = 3;

/** Preset subject colors (picked in the UI). */
export const SUBJECT_COLORS = ['#8ab4ff', '#c79bff', '#ff8fb1', '#ffb86b', '#f2e46a', '#7be0a6', '#5fd8e6', '#a0a8d8'];

/** migrations[n] upgrades data from version n to n+1. */
const migrations: Record<number, (d: any) => any> = {
  // Files written before versioning existed are treated as version 0.
  0: (d) => ({ ...d, version: 1 }),
  // v2 adds subjects; existing tasks are left unassigned.
  1: (d) => ({
    ...d,
    version: 2,
    subjects: [],
    tasks: (d.tasks ?? []).map((t: any) => ({ ...t, subjectId: null }))
  }),
  // v3 adds a free-text description to each task.
  2: (d) => ({ ...d, version: 3, tasks: (d.tasks ?? []).map((t: any) => ({ ...t, description: '' })) }),
};

export function emptyData(): Data {
  return { version: CURRENT_VERSION, subjects: [], tasks: [], notes: [] };
}

/** Parses stored JSON, upgrading it to the current version. Throws on unreadable or too-new data. */
export function parseData(raw: string): Data {
  if (!raw.trim()) return emptyData();
  let d = JSON.parse(raw);
  if (typeof d !== 'object' || d === null) throw new Error('Data file is not an object');
  let v = typeof d.version === 'number' ? d.version : 0;
  if (v > CURRENT_VERSION) throw new Error(`Data was saved by a newer Vega (v${v}); please update.`);
  while (v < CURRENT_VERSION) {
    d = migrations[v](d);
    v = d.version;
  }
  const list = (x: unknown) => (Array.isArray(x) ? x : []);
  const subjects: Subject[] = list(d.subjects);
  const known = new Set(subjects.map((s) => s.id));
  // Drop references to subjects that no longer exist.
  const tasks: Task[] = list(d.tasks).map((t: Task) => ({ ...t, subjectId: t.subjectId && known.has(t.subjectId) ? t.subjectId : null }));
  return { version: v, subjects, tasks, notes: list(d.notes) };
}

/** yyyy-mm-dd in local time */
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Friendly due-date label: "Today, Nov 20", "Tomorrow, Nov 21", "Tuesday, Nov 24" for the next 6 days,
 * otherwise "Nov 18" (the year is added only when it isn't the current year: "Nov 18, 2027").
 */
export function formatDue(due: string, now = new Date(), locale?: string): string {
  const [y, m, d] = due.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((date.getTime() - start.getTime()) / 86_400_000);
  const short = date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  if (days === 0) return `Today, ${short}`;
  if (days === 1) return `Tomorrow, ${short}`;
  if (days >= 2 && days <= 6) return date.toLocaleDateString(locale, { weekday: 'long', month: 'short', day: 'numeric' });
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric', ...(y !== now.getFullYear() && { year: 'numeric' }) });
}
