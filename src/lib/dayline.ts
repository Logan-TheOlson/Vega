import { addDays, itemsByDay, layoutColumns, toMinutes } from './calendar';
import type { SubjectEvent } from './model';

/** The hours the day line covers when nothing falls outside them. */
const FROM = 7, TO = 22, AHEAD = 30, LISTED = 3;

export type Block = { key: string; title: string; left: number; width: number; top: number; height: number; color?: string; past: boolean };
export type Upcoming = { key: string; title: string; date: string; time: string | null; color?: string };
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
    return { key: t.key, title: t.event.title, left: pct(t.span.start), width: pct(t.span.end) - pct(t.span.start), top: (col / cols) * 100, height: 100 / cols, color: t.event.color, past: t.span.end <= nowMin };
  });
  const next: Upcoming[] = [];
  for (const [date, items] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const left = [...items.allDay.flatMap((i) => (i.kind === 'event' ? [i] : [])), ...items.timed.filter((i) => date !== today || (i.span?.end ?? 0) > nowMin)];
    for (const i of left) next.push({ key: i.key, title: i.event.title, date, time: i.event.time, color: i.event.color });
  }
  next.sort((a, b) => a.date.localeCompare(b.date) || (a.time ? toMinutes(a.time) : -1) - (b.time ? toMinutes(b.time) : -1));
  if (!blocks.length && !next.length) return null;
  return { from, to, blocks, now: nowMin >= lo && nowMin <= lo + size ? pct(nowMin) : null, next: next.slice(0, LISTED) };
}
