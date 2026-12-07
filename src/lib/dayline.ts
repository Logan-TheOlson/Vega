import { addDays, itemsByDay, layoutColumns, toMinutes } from './calendar';
import type { SubjectEvent } from './model';

/** The hours the day line covers when nothing falls outside them. */
const FROM = 7, TO = 22, AHEAD = 30, LISTED = 3;

export type Block = { id: string; start: number; end: number; key: string; title: string; left: number; width: number; top: number; height: number; color?: string; past: boolean };
export type Upcoming = { id: string; start: number | null; end: number | null; key: string; title: string; date: string; time: string | null; color?: string };
export type DayLine = { from: number; to: number; blocks: Block[]; now: number | null; next: Upcoming[] };

/**
 * A subject's day as a line (today's timed dates as parts of it, overlapping ones sharing the line's height) and what comes next:
 * the dates that have not finished yet, today's first. Percentages are along the line.
 */
export function dayLine(events: SubjectEvent[], today: string, nowMin: number): DayLine | null {
  const days = itemsByDay([], events, today, addDays(today, AHEAD));
  const todays = (days.get(today)?.timed ?? []).flatMap((t) => (t.span ? [{ ...t, span: t.span }] : []));
  let from = FROM, to = TO;
  for (const t of todays) { from = Math.min(from, Math.floor(t.span.start / 60)); to = Math.max(to, Math.ceil(t.span.end / 60)); }
  const lo = from * 60, size = (to - from) * 60, pct = (m: number) => ((m - lo) / size) * 100;
  const lanes = layoutColumns(todays.map((t) => ({ id: t.key, ...t.span })));
  const blocks = todays.map((t) => {
    const { col, cols } = lanes.get(t.key)!;
    return { id: t.event.id, start: t.span.start, end: t.span.end, key: t.key, title: t.event.title, left: pct(t.span.start), width: pct(t.span.end) - pct(t.span.start), top: (col / cols) * 100, height: 100 / cols, color: t.event.color, past: t.span.end <= nowMin };
  });
  const next: Upcoming[] = [];
  for (const [date, items] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const left = [...items.allDay.flatMap((i) => (i.kind === 'event' ? [i] : [])), ...items.timed.filter((i) => date !== today || (i.span?.end ?? 0) > nowMin)];
    for (const i of left) next.push({ id: i.event.id, start: i.span?.start ?? null, end: i.span?.end ?? null, key: i.key, title: i.event.title, date, time: i.event.time, color: i.event.color });
  }
  next.sort((a, b) => a.date.localeCompare(b.date) || (a.time ? toMinutes(a.time) : -1) - (b.time ? toMinutes(b.time) : -1));
  if (!blocks.length && !next.length) return null;
  return { from, to, blocks, now: nowMin >= lo && nowMin <= lo + size ? pct(nowMin) : null, next: next.slice(0, LISTED) };
}

/** A time of day, in minutes, as it reads on the line: 9:30a. */
export const clock = (m: number) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h < 12 ? 'a' : 'p'}`; };

/** How soon a date today is ("now", "in 40 min", "in 2h 10m"); null for one that is not a timed date today. */
export function soon(u: Pick<Upcoming, 'date' | 'start' | 'end'>, today: string, nowMin: number): string | null {
  if (u.date !== today || u.start === null) return null;
  if (nowMin >= u.start) return 'now';
  const d = u.start - nowMin;
  return d < 60 ? `in ${d} min` : `in ${Math.floor(d / 60)}h${d % 60 ? ` ${d % 60}m` : ''}`;
}
