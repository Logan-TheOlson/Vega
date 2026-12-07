import { itemsByDay, layoutColumns } from './calendar';
import type { SubjectEvent } from './model';

/** The hours the day line covers when nothing falls outside them. */
const FROM = 7, TO = 22;

export type Block = { id: string; start: number; end: number; key: string; title: string; left: number; width: number; top: number; height: number; color?: string; past: boolean };
export type DayLine = { from: number; to: number; blocks: Block[]; now: number | null };

/** Today's timed dates as parts of a line (overlapping ones sharing its height) and where now is on it; percentages are along the line. */
export function dayLine(events: SubjectEvent[], today: string, nowMin: number): DayLine {
  const todays = (itemsByDay([], events, today, today).get(today)?.timed ?? []).flatMap((t) => (t.span ? [{ ...t, span: t.span }] : []));
  let from = FROM, to = TO;
  for (const t of todays) { from = Math.min(from, Math.floor(t.span.start / 60)); to = Math.max(to, Math.ceil(t.span.end / 60)); }
  const lo = from * 60, size = (to - from) * 60, pct = (m: number) => ((m - lo) / size) * 100;
  const lanes = layoutColumns(todays.map((t) => ({ id: t.key, ...t.span })));
  const blocks = todays.map((t) => {
    const { col, cols } = lanes.get(t.key)!;
    return { id: t.event.id, start: t.span.start, end: t.span.end, key: t.key, title: t.event.title, left: pct(t.span.start), width: pct(t.span.end) - pct(t.span.start), top: (col / cols) * 100, height: 100 / cols, color: t.event.color, past: t.span.end <= nowMin };
  });
  return { from, to, blocks, now: nowMin >= lo && nowMin <= lo + size ? pct(nowMin) : null };
}

/** A time of day, in minutes, as it reads on the line: 9:30a. */
export const clock = (m: number) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h < 12 ? 'a' : 'p'}`; };
/** A wait in minutes: 40 min, 2h, 3h 50m. */
export const wait = (d: number) => (d < 60 ? `${d} min` : `${Math.floor(d / 60)}h${d % 60 ? ` ${d % 60}m` : ''}`);

const AFTER = ['the quiet stars.', 'a sky of your own.', 'all the cosmos.', 'the long dark glow.', 'starlight, unhurried.'];
const DONE = ["You're all done, but the stars are just clocking in.", 'Nothing else today. Galaxies keep turning, unhurried.', "You're all done; even starlight takes its time.", "All clear for today. The cosmos isn't finished.", "You're free. The orbits don't need you.", "That's everything today. The long dark glow awaits."];
const pick = <T,>(list: T[], seed: string) => list[[...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];

export type Status = { now?: { id: string; title: string }; next?: { id: string; title: string; in: number }; after?: string; done?: string };
/**
 * What the day is doing, for the line under the bar: the date you are in, how long until the next one that day, or,
 * when nothing more is coming today, something about space.
 */
export function status(blocks: Block[], today: string, nowMin: number): Status {
  const current = blocks.find((b) => b.start <= nowMin && nowMin < b.end);
  const upcoming = blocks.filter((b) => b.start > nowMin).toSorted((a, b) => a.start - b.start)[0];
  const next = upcoming && { id: upcoming.id, title: upcoming.title, in: upcoming.start - nowMin };
  if (!current && !next) return { done: pick(DONE, today) };
  if (!next) return { now: current, after: pick(AFTER, today) };
  return { now: current && { id: current.id, title: current.title }, next };
}
