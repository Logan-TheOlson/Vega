import { normalizeFolders } from './folders';

export type RepeatUnit = 'day' | 'week' | 'month' | 'year';
/**
 * A repeat rule, counted from the task's due date.
 * - day:   every N days
 * - week:  every N weeks on `days` (0 = Sunday … 6 = Saturday)
 * - month: every N months on the `days` of the month (1–31; clamped to short months, so the 31st never drifts)
 * - year:  every N years on `month` (0–11) and `day`
 */
export type Repeat = {
  unit: RepeatUnit;
  every: number;
  days?: number[];
  day?: number;
  month?: number;
  /** Last date (yyyy-mm-dd) an occurrence may fall on; no more are created after it. */
  until?: string;
};

/** One step of a project. */
/** A step of a project. `auto` marks a date Vega spread over the project's time, which may be spread again; a date set by hand is never moved. */
export type Step = { id: string; title: string; done: boolean; due: string | null; auto?: true };

export type Subject = { id: string; name: string; color: string; created: number };
export type Task = { id: string; title: string; due: string | null; done: boolean; created: number; subjectId: string | null; description: string;
  /** A time of day the task is due (hh:mm), when it has a date; without it the task is due any time that day. */
  dueTime?: string;
  /** How this task repeats, or null. */
  repeat: Repeat | null;
  /** The id it had in the calendar file it was imported from, so importing that file again skips it. */
  uid?: string;
  /** The next occurrence created when this repeating task was completed. */
  nextId?: string | null;
  /** Present (even if empty) when this task is a project: a big job with a deadline, done in steps. */
  steps?: Step[];
};
/** A folder of notes. Folders nest; the top ones live in a subject (or in Unfiled when subjectId is null). */
export type Folder = { id: string; name: string; parentId: string | null; subjectId: string | null; created: number };
export type Note = { id: string; title: string; body: string; updated: number; subjectId: string | null; folderId: string | null;
  /** Pen drawings and marks on the text, as saved by `serializeInk` (kept at the end of the note's file). */
  ink?: string };

/** Something with a date that belongs to a subject: an exam, a deadline, a class meeting (which can repeat). */
export type SubjectEvent = { id: string; subjectId: string; title: string; date: string; time: string | null;
  /** When a timed date ends (same day, after `time`); without it the date is shown as an hour long. */
  endTime?: string | null; repeat: Repeat | null;
  /** Occurrences of a repeating date that were removed or edited on their own (yyyy-mm-dd). */
  exdates?: string[];
  /** Notes about the date, and a color of its own (otherwise it takes its subject's). */
  description?: string;
  color?: string;
  /** The id it had in the calendar file it was imported from, so importing that file again skips it. */
  uid?: string };

/** A file copied into Vega, or a web link, attached to a subject. */
export type Attachment =
  | { id: string; subjectId: string; kind: 'file'; name: string; size: number; added: number }
  | { id: string; subjectId: string; kind: 'link'; name: string; url: string; added: number };
export type Data = { version: number; subjects: Subject[]; tasks: Task[]; notes: Note[]; folders: Folder[]; events: SubjectEvent[]; attachments: Attachment[] };

/** Bump when the stored shape changes, and add a step to `migrations`. */
export const CURRENT_VERSION = 6;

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
  // v4 adds weekday repeats; existing tasks don't repeat.
  3: (d) => ({ ...d, version: 4, tasks: (d.tasks ?? []).map((t: any) => ({ ...t, repeat: null })) }),
  // v5 adds subject hubs: notes can belong to a subject, and subjects can have dates and attachments.
  4: (d) => ({ ...d, version: 5, notes: (d.notes ?? []).map((n: any) => ({ ...n, subjectId: null })), events: [], attachments: [] }),
  // v6 adds folders for notes; existing notes are not in a folder.
  5: (d) => ({ ...d, version: 6, folders: [], notes: (d.notes ?? []).map((n: any) => ({ ...n, folderId: null })) }),
};

const cleanDays = (x: unknown, lo = 0, hi = 6): number[] | null => {
  if (!Array.isArray(x)) return null;
  const days = [...new Set(x.filter((n): n is number => Number.isInteger(n) && n >= lo && n <= hi))].sort((a, b) => a - b);
  return days.length ? days : null;
};
const intIn = (x: unknown, lo: number, hi: number) => (Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi ? (x as number) : undefined);

/** Cleans a stored repeat rule. Old files stored a plain weekday list, which becomes a weekly rule. */
export function normRepeat(x: unknown): Repeat | null {
  if (Array.isArray(x)) {
    const days = cleanDays(x);
    return days ? { unit: 'week', every: 1, days } : null;
  }
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  const every = intIn(r.every, 1, 99) ?? 1;
  const until = typeof r.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.until) ? r.until : undefined;
  const rule = normRule(r, every);
  return rule && until ? { ...rule, until } : rule;
}

function normRule(r: Record<string, unknown>, every: number): Repeat | null {
  switch (r.unit) {
    case 'day': return { unit: 'day', every };
    case 'week': { const days = cleanDays(r.days); return days ? { unit: 'week', every, days } : null; }
    case 'month': {
      // Older files stored a single `day`.
      const legacy = intIn(r.day, 1, 31);
      return { unit: 'month', every, days: cleanDays(r.days, 1, 31) ?? (legacy ? [legacy] : undefined) };
    }
    case 'year': return { unit: 'year', every, month: intIn(r.month, 0, 11), day: intIn(r.day, 1, 31) };
    default: return null;
  }
}

/** Cleans stored project steps; anything that is not a list means the task is not a project. */
export function normSteps(x: unknown): Step[] | undefined {
  if (!Array.isArray(x)) return undefined;
  return x
    .filter((s: any) => s && typeof s === 'object' && typeof s.id === 'string')
    .map((s: any) => ({ id: s.id, title: typeof s.title === 'string' ? s.title : '', done: s.done === true, due: isYmd(s.due) ? s.due : null, ...(s.auto === true && isYmd(s.due) && { auto: true as const }) }));
}

const isYmd = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const isTime = (x: unknown): x is string => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);

export function emptyData(): Data {
  return { version: CURRENT_VERSION, subjects: [], tasks: [], notes: [], folders: [], events: [], attachments: [] };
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
  const str = (x: unknown, fallback = '') => (typeof x === 'string' ? x : fallback);
  const num = (x: unknown, fallback = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
  const tasks: Task[] = list(d.tasks)
    .filter((t: any) => t && typeof t === 'object' && typeof t.id === 'string')
    .map((t: any) => ({
      ...t, title: str(t.title), description: str(t.description), done: t.done === true, created: num(t.created),
      due: isYmd(t.due) ? t.due : null, ...(typeof t.nextId === 'string' && { nextId: t.nextId }),
      subjectId: t.subjectId && known.has(t.subjectId) ? t.subjectId : null, repeat: normRepeat(t.repeat),
      steps: normSteps(t.steps)
    }))
    .map((t: any) => { if (t.steps === undefined) delete t.steps; else t.repeat = null; if (!(isTime(t.dueTime) && t.due)) delete t.dueTime; return t as Task; });
  const ref = (id: unknown) => (typeof id === 'string' && known.has(id) ? id : null);
  const { folders, notes } = normalizeFolders(list(d.folders), list(d.notes)
    .filter((n: any) => n && typeof n === 'object' && typeof n.id === 'string')
    .map((n: any) => ({ id: n.id, title: str(n.title), body: str(n.body), updated: num(n.updated), subjectId: ref(n.subjectId), folderId: typeof n.folderId === 'string' ? n.folderId : null, ...(typeof n.ink === 'string' && n.ink && { ink: n.ink }) })), known);
  // Dates and attachments only make sense inside a subject, so ones that lost theirs are dropped.
  const events: SubjectEvent[] = list(d.events)
    .filter((e: any) => e && typeof e.id === 'string' && typeof e.title === 'string' && isYmd(e.date) && ref(e.subjectId))
    .map((e: any) => ({ id: e.id, subjectId: e.subjectId, title: e.title, date: e.date, time: isTime(e.time) ? e.time : null,
      ...(isTime(e.time) && isTime(e.endTime) && e.endTime > e.time && { endTime: e.endTime }), repeat: normRepeat(e.repeat),
      ...(Array.isArray(e.exdates) && e.exdates.some(isYmd) && { exdates: e.exdates.filter(isYmd) }),
      ...(typeof e.description === 'string' && e.description.trim() && { description: e.description }),
      ...(typeof e.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(e.color) && { color: e.color }),
      ...(typeof e.uid === 'string' && e.uid && { uid: e.uid }) }));
  const attachments: Attachment[] = list(d.attachments).filter(
    (a: any) =>
      a && typeof a.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(a.id) && typeof a.name === 'string' && ref(a.subjectId) &&
      ((a.kind === 'file' && typeof a.size === 'number') || (a.kind === 'link' && typeof a.url === 'string'))
  ).map((a: any) => (a.kind === 'file'
    ? { id: a.id, subjectId: a.subjectId, kind: 'file', name: a.name, size: a.size, added: num(a.added) }
    : { id: a.id, subjectId: a.subjectId, kind: 'link', name: a.name, url: a.url, added: num(a.added) }));
  return { version: v, subjects, tasks, notes, folders, events, attachments };
}

/** yyyy-mm-dd in local time */
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A yyyy-mm-dd key as a local date. */
export const parseKey = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
/** A key plus `n` days, in local time. */
export const addDays = (key: string, n: number) => { const d = parseKey(key); d.setDate(d.getDate() + n); return ymd(d); };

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

const parseYmd = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
const DAY_MS = 86_400_000;
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY_MS);
const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
/** The given days of one month as sorted date keys; days past the month's end fall on its last day. */
const monthDates = (y: number, m: number, days: number[]): string[] =>
  [...new Set(days.map((d) => Math.min(d, daysInMonth(y, m))))].sort((a, b) => a - b).map((d) => ymd(new Date(y, m, d)));

/**
 * Due date of the next occurrence: the first date of the rule that is after both the task's due date
 * and today, so finishing a task early moves it past its due date and finishing late never schedules the past.
 */
export function nextOccurrence(rule: Repeat, due: string | null, today: string): string {
  const base = due && due > today ? due : today; // the result must be strictly after this day
  const baseDate = parseYmd(base);
  const anchor = parseYmd(due ?? today);

  switch (rule.unit) {
    case 'day': {
      const n = Math.floor(daysBetween(anchor, baseDate) / rule.every) + 1;
      const d = new Date(anchor);
      d.setDate(d.getDate() + n * rule.every);
      return ymd(d);
    }
    case 'week': {
      const days = rule.days ?? [anchor.getDay()];
      const weekStart = new Date(anchor);
      weekStart.setDate(weekStart.getDate() - anchor.getDay());
      const d = new Date(baseDate);
      for (let i = 0; i < 7 * rule.every + 7; i++) {
        d.setDate(d.getDate() + 1);
        const week = Math.floor(daysBetween(weekStart, d) / 7);
        if (days.includes(d.getDay()) && week % rule.every === 0) return ymd(d);
      }
      return ymd(d);
    }
    case 'month': {
      const days = rule.days?.length ? rule.days : [anchor.getDate()];
      for (let k = 0; k < 1200; k++) {
        const first = new Date(anchor.getFullYear(), anchor.getMonth() + k * rule.every, 1);
        for (const key of monthDates(first.getFullYear(), first.getMonth(), days)) if (key > base) return key;
      }
      return base;
    }
    case 'year': {
      const month = rule.month ?? anchor.getMonth();
      const day = rule.day ?? anchor.getDate();
      for (let k = 0; k < 200; k++) {
        const y = anchor.getFullYear() + k * rule.every;
        const cand = new Date(y, month, Math.min(day, daysInMonth(y, month)));
        if (ymd(cand) > base) return ymd(cand);
      }
      return base;
    }
  }
}

/** First date on or after `today` that fits the rule; used when repeat is switched on for a task without a due date. */
export function firstOccurrence(rule: Repeat, today: string): string {
  if (rule.unit === 'month' && rule.days?.length) {
    const t = parseYmd(today);
    for (let k = 0; k < 2; k++) {
      const first = new Date(t.getFullYear(), t.getMonth() + k, 1);
      for (const key of monthDates(first.getFullYear(), first.getMonth(), rule.days)) if (key >= today) return key;
    }
  }
  if (rule.unit === 'year') {
    const t = parseYmd(today);
    const month = rule.month ?? t.getMonth();
    const day = rule.day ?? t.getDate();
    for (let k = 0; k < 2; k++) {
      const y = t.getFullYear() + k;
      const key = ymd(new Date(y, month, Math.min(day, daysInMonth(y, month))));
      if (key >= today) return key;
    }
  }
  if (rule.unit !== 'week') return today;
  const days = rule.days ?? [];
  const start = parseYmd(today);
  const weekStart = new Date(start);
  weekStart.setDate(weekStart.getDate() - start.getDay());
  const d = new Date(start);
  for (let i = 0; i < 7 * rule.every + 7; i++) {
    const week = Math.floor(daysBetween(weekStart, d) / 7);
    if (days.includes(d.getDay()) && week % rule.every === 0) return ymd(d);
    d.setDate(d.getDate() + 1);
  }
  return today;
}

const ordinal = (n: number) => {
  const v = n % 100;
  return `${n}${['th', 'st', 'nd', 'rd'][(v - 20) % 10] ?? ['th', 'st', 'nd', 'rd'][v] ?? 'th'}`;
};

/** "Every day", "Every weekday", "Every Fri", "Every 2 weeks on Fri", "Every month on the 1st, 15th", … */
export function repeatLabel(rule: Repeat, locale?: string, now = new Date()): string {
  const base = repeatBase(rule, locale);
  if (!rule.until) return base;
  const [y, m, d] = rule.until.split('-').map(Number);
  const date = new Date(y, m - 1, d).toLocaleDateString(locale, { month: 'short', day: 'numeric', ...(y !== now.getFullYear() && { year: 'numeric' }) });
  return `${base} until ${date}`;
}

function repeatBase(rule: Repeat, locale?: string): string {
  const n = rule.every;
  const dayName = (i: number, style: 'short' | 'long') => new Date(2024, 0, 7 + i).toLocaleDateString(locale, { weekday: style }); // 2024-01-07 was a Sunday
  switch (rule.unit) {
    case 'day':
      return n === 1 ? 'Every day' : `Every ${n} days`;
    case 'week': {
      const days = [...(rule.days ?? [])].sort((a, b) => a - b);
      if (n === 1 && days.length === 7) return 'Every day';
      if (n === 1 && days.join() === '1,2,3,4,5') return 'Every weekday';
      if (n === 1) return `Every ${days.map((d) => dayName(d, days.length === 1 ? 'long' : 'short')).join(', ')}`;
      return `Every ${n} weeks on ${days.map((d) => dayName(d, 'short')).join(', ')}`;
    }
    case 'month':
      return `Every ${n === 1 ? 'month' : `${n} months`}${rule.days?.length ? ` on the ${[...rule.days].sort((a, b) => a - b).map(ordinal).join(', ')}` : ''}`;
    case 'year': {
      const when = rule.day !== undefined && rule.month !== undefined
        ? ` on ${new Date(2024, rule.month, 1).toLocaleDateString(locale, { month: 'short' })} ${rule.day}` : '';
      return `Every ${n === 1 ? 'year' : `${n} years`}${when}`;
    }
  }
}

/** Dates (yyyy-mm-dd) an event falls on between `from` and `to`, oldest first. */
export function eventOccurrences(ev: SubjectEvent, from: string, to: string): string[] {
  if (!ev.repeat) return ev.date >= from && ev.date <= to ? [ev.date] : [];
  const out: string[] = [];
  let d = ev.date;
  for (let i = 0; i < 5000 && d <= to; i++) {
    if (ev.repeat.until && d > ev.repeat.until) break;
    if (d >= from && !ev.exdates?.includes(d)) out.push(d);
    d = nextOccurrence(ev.repeat, d, d);
  }
  return out;
}

/** The event's next date on or after `today`, or null when it has none left. */
export function nextEventDate(ev: SubjectEvent, today: string): string | null {
  if (!ev.repeat) return ev.date >= today ? ev.date : null;
  let d = ev.date;
  for (let i = 0; i < 5000; i++) {
    if (ev.repeat.until && d > ev.repeat.until) return null;
    if (d >= today && !ev.exdates?.includes(d)) return d;
    d = nextOccurrence(ev.repeat, d, d);
  }
  return null;
}

/** "10:30" -> "10:30 AM" (or the 24-hour form, depending on the locale). */
export function formatTime(t: string, locale?: string): string {
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let n = bytes / 1024;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n >= 10 || Number.isInteger(n) ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}
