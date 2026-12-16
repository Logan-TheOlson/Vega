import { describe, expect, it } from 'vitest';
import type { Step } from './model';
import { clampDay, dayAt, layout, ticks } from './steptimeline';

const step = (id: string, due: string | null = null, done = false): Step => ({ id, title: id, done, due });
const FROM = '2026-12-10', DUE = '2026-12-20';

describe('layout', () => {
  it('places dated steps along the strip and undated ones aside', () => {
    const l = layout([step('a', '2026-12-10'), step('b', '2026-12-15'), step('c')], FROM, DUE);
    expect(l.placed.map((m) => m.pos)).toEqual([0, 0.5]);
    expect(l.loose.map((m) => m.step.id)).toEqual(['c']);
    expect(l.loose[0].n).toBe(3);
  });
  it('stacks steps sharing a day', () => {
    const l = layout([step('a', '2026-12-12'), step('b', '2026-12-12')], FROM, DUE);
    expect(l.placed.map((m) => m.lane)).toEqual([0, 1]);
    expect(l.lanes).toBe(2);
  });
  it('pins dates outside the span to the ends', () => {
    const l = layout([step('a', '2026-12-01'), step('b', '2026-12-30')], FROM, DUE);
    expect(l.placed.map((m) => [m.pos, m.out])).toEqual([[0, 'before'], [1, 'after']]);
  });
  it('copes with a deadline today', () => {
    expect(layout([step('a', FROM)], FROM, FROM).placed[0].pos).toBe(0.5);
  });
});

describe('dayAt', () => {
  it('snaps to whole days and stays inside the span', () => {
    expect(dayAt(0.26, FROM, DUE)).toBe('2026-12-13');
    expect(dayAt(-1, FROM, DUE)).toBe(FROM);
    expect(dayAt(2, FROM, DUE)).toBe(DUE);
  });
});

describe('clampDay', () => {
  const steps = [step('a', '2026-12-12'), step('b', '2026-12-15'), step('c', '2026-12-18')];
  it('keeps a step between its neighbours, allowing the same day', () => {
    expect(clampDay(steps, 'b', '2026-12-11', FROM, DUE)).toBe('2026-12-12');
    expect(clampDay(steps, 'b', '2026-12-19', FROM, DUE)).toBe('2026-12-18');
    expect(clampDay(steps, 'b', '2026-12-16', FROM, DUE)).toBe('2026-12-16');
  });
  it('holds the first and last inside today..deadline', () => {
    expect(clampDay(steps, 'a', '2026-12-01', FROM, DUE)).toBe(FROM);
    expect(clampDay(steps, 'c', '2026-12-30', FROM, DUE)).toBe(DUE);
  });
  it('ignores finished and undated neighbours', () => {
    const s = [step('a', '2026-12-18', true), step('b', '2026-12-14'), step('c')];
    expect(clampDay(s, 'b', '2026-12-11', FROM, DUE)).toBe('2026-12-11');
    expect(clampDay(s, 'c', '2026-12-12', FROM, DUE)).toBe('2026-12-14');
  });
  it('leaves a step alone when its neighbours are out of order', () => {
    const s = [step('a', '2026-12-18'), step('b', '2026-12-14'), step('c', '2026-12-12')];
    expect(clampDay(s, 'b', '2026-12-16', FROM, DUE)).toBe('2026-12-14');
  });
});

describe('ticks', () => {
  it('is every day for a short span and every week for a long one', () => {
    expect(ticks(3)).toEqual([0, 1, 2, 3]);
    expect(ticks(60)).toEqual([0, 7, 14, 21, 28, 35, 42, 49, 56]);
  });
});
