import { addDays, addMonths, weekDays, weeksFrom } from './calendar';

/** The calendar's views, and the pure arithmetic behind them (what days each shows, how a pinch blends one into the next). */
export type View = 'month' | 'week' | '3day';
export const VIEWS: [View, string][] = [['month', 'Month'], ['week', 'Week'], ['3day', '3 days']];
/** From widest to narrowest: pinching in moves right along this list. */
export const ZOOM: View[] = ['month', 'week', '3day'];
/** How much bigger one view is than the next: pinching this far brings the other view to full size. */
export const STEP = 2;

export const asView = (v: unknown): View => (v === 'week' || v === '3day' ? v : 'month');

/** The date a click on "next" or "previous" (`n` = ±1) moves to. */
export const stepDate = (view: View, cursor: string, n: number) => (view === 'month' ? addMonths(cursor, n) : addDays(cursor, n * (view === 'week' ? 7 : 3)));

/** The days a view shows: six weeks from `monthStart`, the week around `cursor`, or three days from it. */
export const viewDays = (view: View, cursor: string, monthStart: string): string[] =>
  view === 'month' ? weeksFrom(monthStart, 6) : view === 'week' ? weekDays(cursor) : [cursor, addDays(cursor, 1), addDays(cursor, 2)];

/**
 * The days drawn: the time-grid views draw a screenful of extra days on each side (clipped away) so there is something
 * to slide in while panning; month draws `extra` more weeks above and below.
 */
export const shownDays = (view: View, days: string[], monthStart: string, extra: number): string[] =>
  view === 'month' ? weeksFrom(addDays(monthStart, -7 * extra), 6 + 2 * extra) : Array.from({ length: days.length * 3 }, (_, i) => addDays(days[0], i - days.length));

/** The view a pinch of `scale` (above 1 spreads, below pinches) is heading to: one step along ZOOM, never past either end. */
export const pinchTarget = (view: View, scale: number): View => ZOOM[Math.max(0, Math.min(ZOOM.length - 1, ZOOM.indexOf(view) + (scale > 1 ? 1 : -1)))];

/** The views one pinch step away, kept drawn ahead of time. */
export const neighbors = (view: View): View[] => (ZOOM.includes(view) ? ZOOM.filter((_, i) => Math.abs(i - ZOOM.indexOf(view)) === 1) : []);

/** 0 when the pinch has not started (or has nowhere to go), 1 when the other view is at full size. */
export const pinchProgress = (view: View, scale: number) => (pinchTarget(view, scale) === view ? 0 : Math.min(1, Math.abs(Math.log(scale)) / Math.log(STEP)));

/** How much of the other view shows: it blends in over the middle of the zoom, smoothly. */
export const blendAt = (progress: number) => { const t = Math.max(0, Math.min(1, (progress - 0.2) / 0.6)); return t * t * (3 - 2 * t); };

/** The size of the view being pinched towards, relative to full size. */
export const ghostScaleAt = (scale: number, landed: boolean) => (landed ? 1 : scale >= 1 ? scale / STEP : scale * STEP);
