import { describe, expect, it } from 'vitest';
import { STEP, asView, blendAt, ghostScaleAt, neighbors, pinchProgress, pinchTarget, shownDays, stepDate, viewDays } from './calview';

describe('calendar views', () => {
  it('reads a saved view, falling back to month', () => {
    expect([asView('week'), asView('3day'), asView('month'), asView('x'), asView(null)]).toEqual(['week', '3day', 'month', 'month', 'month']);
  });
  it('steps by a month, a week or three days', () => {
    expect(stepDate('month', '2026-01-31', 1)).toBe('2026-02-01');
    expect(stepDate('week', '2026-03-10', -1)).toBe('2026-03-03');
    expect(stepDate('3day', '2026-03-10', 1)).toBe('2026-03-13');
  });
  it('shows six weeks, one week or three days', () => {
    expect(viewDays('month', '2026-03-10', '2026-03-01')).toHaveLength(42);
    expect(viewDays('week', '2026-03-10', '')).toHaveLength(7);
    expect(viewDays('3day', '2026-03-10', '')).toEqual(['2026-03-10', '2026-03-11', '2026-03-12']);
  });
  it('draws a screenful more on each side', () => {
    const days = viewDays('3day', '2026-03-10', '');
    const shown = shownDays('3day', days, '', 0);
    expect(shown).toHaveLength(9);
    expect(shown[3]).toBe('2026-03-10');
    expect(shownDays('month', viewDays('month', '2026-03-10', '2026-03-01'), '2026-03-01', 2)).toHaveLength(42 + 28);
  });
});

describe('pinch zoom', () => {
  it('goes one step towards week and 3 days when spreading, and back when pinching', () => {
    expect(pinchTarget('month', 1.5)).toBe('week');
    expect(pinchTarget('week', 1.5)).toBe('3day');
    expect(pinchTarget('week', 0.7)).toBe('month');
  });
  it('stops at either end, with no progress', () => {
    expect(pinchTarget('3day', 2)).toBe('3day');
    expect(pinchProgress('3day', 2)).toBe(0);
    expect(pinchProgress('month', 0.5)).toBe(0);
  });
  it('is half way at the square root of the step, and complete at the step', () => {
    expect(pinchProgress('month', Math.sqrt(STEP))).toBeCloseTo(0.5);
    expect(pinchProgress('month', STEP)).toBe(1);
    expect(pinchProgress('month', 100)).toBe(1);
  });
  it('blends in over the middle only', () => {
    expect(blendAt(0.1)).toBe(0);
    expect(blendAt(0.5)).toBeCloseTo(0.5);
    expect(blendAt(0.9)).toBe(1);
  });
  it('sizes the incoming view from the pinch, or full size once landed', () => {
    expect(ghostScaleAt(2, false)).toBe(1);
    expect(ghostScaleAt(0.5, false)).toBe(1);
    expect(ghostScaleAt(1.4, true)).toBe(1);
  });
  it('keeps the views next to this one ready', () => {
    expect(neighbors('month')).toEqual(['week']);
    expect(neighbors('week')).toEqual(['month', '3day']);
  });
});
