import { describe, expect, it } from 'vitest';
import { dayLine } from './dayline';
import type { SubjectEvent } from './model';

const ev = (id: string, date: string, time: string | null, endTime?: string, extra: Partial<SubjectEvent> = {}): SubjectEvent =>
  ({ id, subjectId: 's', title: id, date, time, endTime, repeat: null, ...extra });

describe('the day line', () => {
  it('is nothing when there are no dates', () => {
    expect(dayLine([], '2026-12-06', 600)).toBeNull();
  });
  it('lays today\'s timed dates along the line and marks the time now', () => {
    const l = dayLine([ev('a', '2026-12-06', '09:00', '10:00')], '2026-12-06', 8 * 60)!;
    expect([l.from, l.to]).toEqual([7, 22]);
    expect(l.blocks).toHaveLength(1);
    expect(l.blocks[0].left).toBeCloseTo((2 / 15) * 100);
    expect(l.blocks[0].width).toBeCloseTo((1 / 15) * 100);
    expect(l.now).toBeCloseTo((1 / 15) * 100);
  });
  it('stretches the line to hold early and late dates', () => {
    const l = dayLine([ev('a', '2026-12-06', '05:30', '06:00'), ev('b', '2026-12-06', '22:00', '23:30')], '2026-12-06', 600)!;
    expect([l.from, l.to]).toEqual([5, 24]);
  });
  it('splits the height between overlapping dates', () => {
    const l = dayLine([ev('a', '2026-12-06', '09:00', '10:00'), ev('b', '2026-12-06', '09:30', '10:30')], '2026-12-06', 0)!;
    expect(l.blocks.map((b) => b.height)).toEqual([50, 50]);
    expect(l.blocks.map((b) => b.top).sort()).toEqual([0, 50]);
  });
  it('lists what is next: not finished, in order, today first, three at most', () => {
    const l = dayLine([
      ev('done', '2026-12-06', '08:00', '09:00'), ev('later', '2026-12-06', '15:00', '16:00'), ev('allday', '2026-12-06', null),
      ev('tomorrow', '2026-12-07', '08:00'), ev('far', '2026-12-20', null)
    ], '2026-12-06', 12 * 60)!;
    expect(l.next.map((n) => n.title)).toEqual(['allday', 'later', 'tomorrow']);
    expect(l.blocks.find((b) => b.title === 'done')!.past).toBe(true);
  });
  it('shows repeating dates and leaves out dates that are far off', () => {
    const l = dayLine([ev('w', '2026-12-01', '10:00', '11:00', { repeat: { unit: 'day', every: 1 } }), ev('year', '2027-06-01', null)], '2026-12-06', 0)!;
    expect(l.next[0].date).toBe('2026-12-06');
    expect(l.next.some((n) => n.title === 'year')).toBe(false);
  });
});
