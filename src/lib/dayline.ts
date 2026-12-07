import { itemsByDay, layoutColumns, toMinutes } from './calendar';
import type { SubjectEvent, Task } from './model';

/** The hours the day line covers when nothing falls outside them. */
const FROM = 7, TO = 22;

export type Block = { id: string; subjectId: string; start: number; end: number; key: string; title: string; left: number; width: number; top: number; height: number; color?: string; past: boolean };
/** A task due at a time today: a point on the line. */
export type Mark = { id: string; subjectId: string | null; title: string; at: number; pos: number; past: boolean };
export type DayLine = { from: number; to: number; blocks: Block[]; marks: Mark[]; now: number | null };

/** Today's timed dates as parts of a line (overlapping ones sharing its height) and where now is on it; percentages are along the line. */
export function dayLine(events: SubjectEvent[], today: string, nowMin: number, tasks: Task[] = []): DayLine {
  const todays = (itemsByDay([], events, today, today).get(today)?.timed ?? []).flatMap((t) => (t.span ? [{ ...t, span: t.span }] : []));
  let from = FROM, to = TO;
  const timed = tasks.filter((t) => !t.done && t.due === today && t.dueTime);
  for (const t of todays) { from = Math.min(from, Math.floor(t.span.start / 60)); to = Math.max(to, Math.ceil(t.span.end / 60)); }
  for (const t of timed) { const m = toMinutes(t.dueTime!); from = Math.min(from, Math.floor(m / 60)); to = Math.max(to, Math.min(24, Math.floor(m / 60) + 1)); }
  const lo = from * 60, size = (to - from) * 60, pct = (m: number) => ((m - lo) / size) * 100;
  const lanes = layoutColumns(todays.map((t) => ({ id: t.key, ...t.span })));
  const blocks = todays.map((t) => {
    const { col, cols } = lanes.get(t.key)!;
    return { id: t.event.id, subjectId: t.event.subjectId, start: t.span.start, end: t.span.end, key: t.key, title: t.event.title, left: pct(t.span.start), width: pct(t.span.end) - pct(t.span.start), top: (col / cols) * 100, height: 100 / cols, color: t.event.color, past: t.span.end <= nowMin };
  });
  const marks = timed.map((t) => ({ id: t.id, subjectId: t.subjectId, title: t.title, at: toMinutes(t.dueTime!), pos: pct(toMinutes(t.dueTime!)), past: toMinutes(t.dueTime!) < nowMin })).sort((a, b) => a.at - b.at);
  return { from, to, blocks, marks, now: nowMin >= lo && nowMin <= lo + size ? pct(nowMin) : null };
}

/** A time of day, in minutes, as it reads on the line: 9:30a. */
export const clock = (m: number) => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h < 12 ? 'a' : 'p'}`; };
/** A wait in minutes: 40 min, 2h, 3h 50m. */
export const wait = (d: number) => (d < 60 ? `${d} min` : `${Math.floor(d / 60)}h${d % 60 ? ` ${d % 60}m` : ''}`);

const AFTER = ["you're done for today.", 'the evening is yours.', 'you can go stargazing.', "that's the day.", 'the rest of today is free.', "you're free to wander off.", 'time to look up.', 'the night sky is waiting.'];
const DONE = [
  "You're all done today. Go look at the stars.", "Nothing else on today. The sky's all yours.", "That's everything for today. Enjoy the night sky.", 'All clear for today. Maybe some stargazing?',
  "You're free for the rest of today.", 'Nothing left today. Time to relax.', "Day's done. The stars will be out soon enough.", "You've cleared today. The universe can wait.",
  'Nothing more today. Take a breather.', "That's a wrap for today. Look up when you can.", "You're finished for today. Space isn't going anywhere.", 'No more dates today. Go enjoy the evening.', 'All done. Somewhere out there, a star is rising.'
];
/** One of `list`, chosen by `seed` (a number from 0 up to 1). */
const pick = <T,>(list: T[], seed: number) => list[Math.min(list.length - 1, Math.floor(seed * list.length))];

export type Status = { now?: { id: string; title: string }; next?: { id: string; title: string; in: number }; after?: string; done?: string };
/**
 * What the day is doing, for the line under the bar: the date you are in, how long until the next one that day, or,
 * when nothing more is coming today, something about space (which of the lines is chosen by `seed`).
 */
export function status(blocks: Block[], nowMin: number, seed: number): Status {
  const current = blocks.find((b) => b.start <= nowMin && nowMin < b.end);
  const upcoming = blocks.filter((b) => b.start > nowMin).toSorted((a, b) => a.start - b.start)[0];
  const next = upcoming && { id: upcoming.id, title: upcoming.title, in: upcoming.start - nowMin };
  if (!current && !next) return { done: pick(DONE, seed) };
  if (!next) return { now: current, after: pick(AFTER, seed) };
  return { now: current && { id: current.id, title: current.title }, next };
}
