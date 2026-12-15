/**
 * The arithmetic of sliding the calendar around: how fast the fingers were going, how momentum fades, how a slide is
 * rebased onto whole days and weeks, and where it lands. Plain numbers and day strings in, new ones out: the screen
 * (see FullCalendar.svelte) keeps the state and draws it. `pan` is how far the content is slid, in px.
 */
import { addDays, monthAt, monthOf, nearestMonthStart, parseKey } from './calendar';

/** Recent finger movement, for judging how fast they were going on letting go. Time is given, so it can be tested. */
export class Flick {
  #pts: { t: number; d: number }[] = [];
  /** `d`: how far the content moved (px) at time `t` (ms). */
  track(d: number, t: number) {
    this.#pts.push({ t, d });
    while (this.#pts.length > 1 && t - this.#pts[0].t > 100) this.#pts.shift();
  }
  /** Pixels per millisecond just before letting go; 0 if the fingers had already stopped. Forgets what it was told. */
  speed(now: number): number {
    const recent = this.#pts;
    this.#pts = [];
    const last = recent[recent.length - 1];
    if (!last || recent.length < 2 || now - last.t > 160) return 0;
    return recent.slice(1).reduce((sum, p) => sum + p.d, 0) / Math.max(40, last.t - recent[0].t);
  }
}

/** Momentum starts only when the fingers were faster than this (px/ms); slower, and the view just lands. */
export const FLING_MIN_SPEED = 0.25;
const FLING_STOP = 0.05;
const FLING_DECAY_MS = 220;
const MAX_FRAME_MS = 32;

/** One frame of momentum after `dt` ms: how far to move, the slower speed after, and whether it is over. */
export function flingStep(v: number, dt: number): { px: number; v: number; done: boolean } {
  const d = Math.min(MAX_FRAME_MS, dt);
  const next = v * Math.exp(-d / FLING_DECAY_MS);
  return { px: v * d, v: next, done: Math.abs(next) < FLING_STOP };
}

/** Day views: slides by `px`, rebasing onto whole days so it can go on without a limit. */
export function slideDays(cursor: string, pan: number, px: number, colW: number): { cursor: string; pan: number } {
  pan += px;
  const whole = Math.trunc(pan / colW);
  if (!whole) return { cursor, pan };
  return { cursor: addDays(cursor, -whole), pan: pan - whole * colW };
}

/** Day views: lands on the nearest day counted from `base`; what is left over is the slide that eases out. */
export function landDays(base: string, pan: number, colW: number): { cursor: string; pan: number } {
  const shift = Math.round(pan / colW);
  return { cursor: addDays(base, -shift), pan: pan - shift * colW };
}

/**
 * Month view: slides by `px` (no further than `maxRows` rows either way), rebasing onto whole weeks. `cursor` is set
 * only when the grid moved by a week or more; `focus` is the month in the middle of the view.
 */
export function slideMonth(monthStart: string, pan: number, px: number, rowH: number, maxRows: number): { monthStart: string; cursor: string | null; pan: number; focus: string } {
  pan = Math.max(-maxRows * rowH, Math.min(maxRows * rowH, pan + px));
  const whole = Math.trunc(pan / rowH);
  let cursor: string | null = null;
  if (whole) { monthStart = addDays(monthStart, -whole * 7); cursor = monthOf(monthStart); pan -= whole * rowH; }
  return { monthStart, cursor, pan, focus: monthAt(monthStart, -pan / rowH).slice(0, 7) };
}

/** Month view: lands on the nearest month counted from `base`, its first week at the top; the grid stays where it is on screen. */
export function landMonth(base: string, pan: number, rowH: number): { monthStart: string; cursor: string; pan: number } {
  const monthStart = nearestMonthStart(base, -pan / rowH);
  const weeks = Math.round((parseKey(monthStart).getTime() - parseKey(base).getTime()) / (7 * 86_400_000));
  return { monthStart, cursor: monthOf(monthStart), pan: pan + weeks * rowH };
}

/** How much of a wheel or two-finger scroll turns into sliding: touchpads send a lot of movement for a light brush. */
export const WHEEL_GAIN = 0.5;

/**
 * How far a wheel or two-finger scroll slides the calendar (px, in the direction the content moves), or null when it
 * is not for sliding: in the day views a mostly up-and-down scroll scrolls the hours, unless Shift is held.
 */
export function wheelSlide(view: 'month' | 'days', e: { deltaX: number; deltaY: number; deltaMode: number; shiftKey: boolean }): number | null {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  const dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (view === 'month') {
    const d = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
    return d ? -d * WHEEL_GAIN : null;
  }
  const d = e.shiftKey && !dx ? dy : dx;
  if (!d || (!e.shiftKey && Math.abs(dx) <= Math.abs(dy))) return null;
  return -d * WHEEL_GAIN;
}
