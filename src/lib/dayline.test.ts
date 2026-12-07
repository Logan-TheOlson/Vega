import { describe, expect, it } from 'vitest';
import { clock, dayLine, soon } from './dayline';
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

describe('the countdown', () => {
  const u = (date: string, start: number | null) => ({ date, start, end: start === null ? null : start + 60 });
  it('says now, minutes, or hours and minutes for a timed date today', () => {
    expect(soon(u('2026-12-06', 540), '2026-12-06', 560)).toBe('now');
    expect(soon(u('2026-12-06', 600), '2026-12-06', 560)).toBe('in 40 min');
    expect(soon(u('2026-12-06', 600), '2026-12-06', 480)).toBe('in 2h');
    expect(soon(u('2026-12-06', 790), '2026-12-06', 560)).toBe('in 3h 50m');
  });
  it('leaves other dates to their day', () => {
    expect(soon(u('2026-12-07', 600), '2026-12-06', 0)).toBeNull();
    expect(soon(u('2026-12-06', null), '2026-12-06', 0)).toBeNull();
  });
  it('writes the time of day', () => {
    expect(clock(9 * 60 + 30)).toBe('9:30a');
    expect(clock(0)).toBe('12:00a');
    expect(clock(13 * 60)).toBe('1:00p');
  });
});
