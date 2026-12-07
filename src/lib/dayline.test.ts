import { describe, expect, it } from 'vitest';
import { clock, dayLine, status, wait } from './dayline';
import type { SubjectEvent } from './model';

const ev = (id: string, date: string, time: string | null, endTime?: string, extra: Partial<SubjectEvent> = {}): SubjectEvent =>
  ({ id, subjectId: 's', title: id, date, time, endTime, repeat: null, ...extra });
const T = '2026-12-06';

describe('the day line', () => {
  it('lays today\'s timed dates along the line and marks the time now', () => {
    const l = dayLine([ev('a', T, '09:00', '10:00')], T, 8 * 60);
    expect([l.from, l.to]).toEqual([7, 22]);
    expect(l.blocks).toHaveLength(1);
    expect(l.blocks[0].left).toBeCloseTo((2 / 15) * 100);
    expect(l.blocks[0].width).toBeCloseTo((1 / 15) * 100);
    expect(l.now).toBeCloseTo((1 / 15) * 100);
  });
  it('leaves out other days and all-day dates', () => {
    expect(dayLine([ev('a', '2026-12-07', '09:00'), ev('b', T, null)], T, 0).blocks).toEqual([]);
  });
  it('stretches the line to hold early and late dates', () => {
    const l = dayLine([ev('a', T, '05:30', '06:00'), ev('b', T, '22:00', '23:30')], T, 600);
    expect([l.from, l.to]).toEqual([5, 24]);
  });
  it('splits the height between overlapping dates', () => {
    const l = dayLine([ev('a', T, '09:00', '10:00'), ev('b', T, '09:30', '10:30')], T, 0);
    expect(l.blocks.map((b) => b.height)).toEqual([50, 50]);
  });
  it('shows repeating dates', () => {
    expect(dayLine([ev('w', '2026-12-01', '10:00', '11:00', { repeat: { unit: 'day', every: 1 } })], T, 0).blocks).toHaveLength(1);
  });
});

describe('what the day is doing', () => {
  const blocks = dayLine([ev('lecture', T, '09:00', '10:00'), ev('lab', T, '13:00', '15:00')], T, 0).blocks;
  it('names the date you are in and how long until the next', () => {
    expect(status(blocks, T, 9 * 60 + 20)).toMatchObject({ now: { title: 'lecture' }, next: { title: 'lab', in: 220 } });
  });
  it('counts down to the next one when between dates', () => {
    const s = status(blocks, T, 12 * 60 + 20);
    expect(s.now).toBeUndefined();
    expect(s.next).toMatchObject({ title: 'lab', in: 40 });
  });
  it('says something about space after the last date, and when nothing is on', () => {
    expect(status(blocks, T, 14 * 60).after).toBeTruthy();
    expect(status(blocks, T, 14 * 60).now?.title).toBe('lab');
    expect(status(blocks, T, 16 * 60).done).toBeTruthy();
    expect(status([], T, 0).done).toBeTruthy();
  });
  it('keeps the same line all day', () => {
    expect(status(blocks, T, 16 * 60).done).toBe(status(blocks, T, 20 * 60).done);
  });
});

describe('writing times', () => {
  it('writes waits and the time of day', () => {
    expect(wait(40)).toBe('40 min');
    expect(wait(120)).toBe('2h');
    expect(wait(230)).toBe('3h 50m');
    expect(clock(9 * 60 + 30)).toBe('9:30a');
    expect(clock(13 * 60)).toBe('1:00p');
  });
});
