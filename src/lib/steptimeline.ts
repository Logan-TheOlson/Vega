/** The step timeline: where each step's marker sits between today and the deadline, and where a drag may put it. Pure, so it is easy to test. */
import { addDays, type Step } from './model';
import { days } from './project';

/** `before`/`after`: the step's date falls outside today..deadline, so its marker is pinned to that end. */
export type Marker = { step: Step; n: number; pos: number; lane: number; out?: 'before' | 'after' };
export type Layout = { placed: Marker[]; loose: Marker[]; lanes: number; span: number };

/** Markers for dated steps (pos 0..1 along the strip, markers sharing a day stacked in lanes) and the undated ones. */
export function layout(steps: Step[], from: string, due: string): Layout {
  const span = days(from, due);
  const placed: Marker[] = [], loose: Marker[] = [];
  const perDay = new Map<number, number>();
  steps.forEach((step, i) => {
    if (!step.due) { loose.push({ step, n: i + 1, pos: 0, lane: 0 }); return; }
    const raw = days(from, step.due);
    const d = Math.min(Math.max(raw, 0), span);
    const lane = perDay.get(d) ?? 0;
    perDay.set(d, lane + 1);
    placed.push({ step, n: i + 1, pos: span ? d / span : 0.5, lane, ...(raw < 0 ? { out: 'before' as const } : raw > span ? { out: 'after' as const } : {}) });
  });
  return { placed, loose, lanes: Math.max(1, ...perDay.values()), span };
}

/** The day under a point `frac` (0..1) of the way along the strip. */
export const dayAt = (frac: number, from: string, due: string) => addDays(from, Math.round(Math.min(Math.max(frac, 0), 1) * days(from, due)));

/**
 * The day a step may be dragged to: `day` held inside today..deadline and between the dates of the steps still to do on either side of it
 * (they can share a day, but not be passed). Finished steps do not hold anything back.
 */
export function clampDay(steps: Step[], id: string, day: string, from: string, due: string): string {
  const at = steps.findIndex((s) => s.id === id);
  let lo = from, hi = due;
  steps.forEach((s, i) => {
    if (i === at || s.done || !s.due) return;
    if (i < at && s.due > lo) lo = s.due;
    if (i > at && s.due < hi) hi = s.due;
  });
  if (lo > hi) return steps[at]?.due ?? day;
  return day < lo ? lo : day > hi ? hi : day;
}

/** Ticks along the strip: every day up to a month, then every week. Day offsets from today. */
export function ticks(span: number): number[] {
  const step = span <= 31 ? 1 : 7;
  const out: number[] = [];
  for (let d = 0; d <= span; d += step) out.push(d);
  return out;
}
