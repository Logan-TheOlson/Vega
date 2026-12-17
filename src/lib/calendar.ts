import { addDays, eventOccurrences, formatTime, parseKey, ymd as keyOf, type SubjectEvent, type Task, type Step } from './model';

export const HOUR_PX = 52;
export const STEP_MIN = 15;
/** How long a timed date with no end time is drawn. */
export const DEFAULT_LEN = 60;

export { addDays, parseKey };
export const addMonths = (key: string, n: number) => { const d = parseKey(key); d.setDate(1); d.setMonth(d.getMonth() + n); return keyOf(d); };

/** The first day of the week containing `key` (first = 0 for Sunday, 1 for Monday). */
export function startOfWeek(key: string, first = 0): string {
  const d = parseKey(key);
  return addDays(key, -((d.getDay() - first + 7) % 7));
}
/** The first day shown when the month grid is laid out for `key`'s month. */
export const monthStartFor = (key: string, first = 0): string => startOfWeek(`${key.slice(0, 7)}-01`, first);
/** The day that stands for the month a grid starting at `start` shows: well inside it, whatever weeks the grid was slid to. */
export const monthOf = (start: string): string => addDays(start, 17);
/** `rows` weeks of days from `start`. */
export const weeksFrom = (start: string, rows: number): string[] => Array.from({ length: rows * 7 }, (_, i) => addDays(start, i));
/** The seven days of the week view: the day before `key` through five days after it, so today sits second and the view rolls on with it. */
export const weekDays = (key: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(key, i - 1));

export const toMinutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export function fromMinutes(m: number): string {
  const c = Math.max(0, Math.min(24 * 60 - 1, Math.round(m)));
  return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
}
export const snap = (m: number, step = STEP_MIN) => Math.round(m / step) * step;
/** The time a stretch ending at minute `m` ends: the last minute of the day rather than midnight. */
export const endOf = (m: number) => (m >= 24 * 60 ? '23:59' : fromMinutes(m));
/** A stretch of a day as shown on a block: "9:00 AM – 10:30 AM" (an end at midnight reads as the day's last minute). */
export const formatSpan = (start: number, end: number) => `${formatTime(fromMinutes(start))} – ${formatTime(fromMinutes(end))}`;
/** The stretch a new date covers on the grid: its start to its end, or an hour from its start when it has none. */
export const slotSpan = (time: string, endTime: string | null): { start: number; end: number } => ({ start: toMinutes(time), end: endTime ? toMinutes(endTime) : toMinutes(time) + 60 });

/** Where a timed date sits in its day, in minutes (end is capped at midnight). Null for an all-day date. */
export function eventSpan(ev: Pick<SubjectEvent, 'time' | 'endTime'>): { start: number; end: number } | null {
  if (!ev.time) return null;
  const start = toMinutes(ev.time);
  const end = ev.endTime ? toMinutes(ev.endTime) : start + DEFAULT_LEN;
  return { start, end: Math.min(24 * 60, Math.max(end, start + STEP_MIN)) };
}

/** Side-by-side columns for overlapping blocks: each id gets a column and how many columns its cluster has. */
export function layoutColumns(spans: { id: string; start: number; end: number }[]): Map<string, { col: number; cols: number }> {
  const out = new Map<string, { col: number; cols: number }>();
  const sorted = spans.toSorted((a, b) => a.start - b.start || b.end - a.end);
  let cluster: { id: string; col: number; end: number }[] = [];
  let clusterEnd = -1;
  const flush = () => { const cols = Math.max(0, ...cluster.map((c) => c.col + 1)); for (const c of cluster) out.set(c.id, { col: c.col, cols }); cluster = []; };
  for (const s of sorted) {
    if (cluster.length && s.start >= clusterEnd) flush();
    const taken = new Set(cluster.filter((c) => c.end > s.start).map((c) => c.col));
    let col = 0;
    while (taken.has(col)) col++;
    cluster.push({ id: s.id, col, end: s.end });
    clusterEnd = Math.max(clusterEnd, s.end);
  }
  flush();
  return out;
}

export type CalItem =
  | { kind: 'event'; key: string; event: SubjectEvent; date: string; span: { start: number; end: number } | null }
  | { kind: 'task'; key: string; task: Task; date: string }
  | { kind: 'step'; key: string; task: Task; step: Step; date: string };
export type DayItems = { allDay: CalItem[]; timed: Extract<CalItem, { kind: 'event' }>[] };

/** Everything on the calendar between two days: dates (timed and all-day), open tasks and open project steps. */
export function itemsByDay(tasks: Task[], events: SubjectEvent[], from: string, to: string): Map<string, DayItems> {
  const map = new Map<string, DayItems>();
  const day = (d: string) => { let v = map.get(d); if (!v) map.set(d, (v = { allDay: [], timed: [] })); return v; };
  for (const event of events) {
    for (const date of eventOccurrences(event, from, to)) {
      const span = eventSpan(event);
      const item = { kind: 'event' as const, key: `${event.id}@${date}`, event, date, span };
      if (span) day(date).timed.push(item); else day(date).allDay.push(item);
    }
  }
  for (const task of tasks) {
    if (task.done) continue;
    if (task.due && task.due >= from && task.due <= to) day(task.due).allDay.push({ kind: 'task', key: task.id, task, date: task.due });
    for (const step of task.steps ?? []) {
      if (!step.done && step.due && step.due >= from && step.due <= to) day(step.due).allDay.push({ kind: 'step', key: `${task.id}/${step.id}`, task, step, date: step.due });
    }
  }
  const rank = (i: CalItem) => (i.kind === 'event' ? 0 : i.kind === 'step' ? 1 : 2);
  for (const v of map.values()) {
    v.allDay.sort((a, b) => rank(a) - rank(b));
    v.timed.sort((a, b) => a.span!.start - b.span!.start);
  }
  return map;
}

/** Title shown above the grid for a view. */
export function rangeTitle(view: 'month' | 'week' | '3day', key: string, locale?: string): string {
  const d = parseKey(key);
  if (view === 'month') return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const from = view === 'week' ? addDays(key, -1) : key;
  const a = parseKey(from), b = parseKey(addDays(from, view === 'week' ? 6 : 2));
  const md = (x: Date) => x.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  const end = a.getMonth() === b.getMonth() ? String(b.getDate()) : md(b);
  return `${md(a)} – ${end}, ${b.getFullYear()}`;
}

/** Text that reads on top of a solid fill of this color: dark on light colors, white on dark ones; null if the color is not a #hex one. */
export function inkOn(color: string): string | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#14161f' : '#ffffff';
}

/** The month in the middle of a month grid whose top is `weeks` weeks (may be a fraction) past `base`: the one that is in focus. */
export const monthAt = (base: string, weeks: number): string => monthOf(addDays(base, Math.round(weeks * 7) + 7));
/** Where a slide should settle: the first row of the month in focus, so that month fills the view. */
export const nearestMonthStart = (base: string, weeks: number): string => monthStartFor(monthAt(base, weeks));
