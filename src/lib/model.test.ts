import { describe, expect, it } from 'vitest';
import { CURRENT_VERSION, formatDue, parseData, ymd } from './model';

describe('parseData', () => {
  it('returns empty data for a first run', () => {
    expect(parseData('')).toEqual({ version: CURRENT_VERSION, subjects: [], tasks: [], notes: [] });
  });
  it('migrates unversioned files', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1 };
    const d = parseData(JSON.stringify({ tasks: [t] }));
    expect(d.version).toBe(CURRENT_VERSION);
    expect(d.tasks).toEqual([{ ...t, subjectId: null, description: '' }]);
    expect(d.notes).toEqual([]);
  });
  it('migrates v1 files by adding subjects', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1 };
    const d = parseData(JSON.stringify({ version: 1, tasks: [t], notes: [] }));
    expect(d.subjects).toEqual([]);
    expect(d.tasks[0].subjectId).toBeNull();
  });
  it('clears task references to missing subjects', () => {
    const subj = { id: 's1', name: 'Physics', color: '#fff', created: 1 };
    const mk = (id: string, subjectId: string) => ({ id, title: id, due: null, done: false, created: 1, subjectId, description: '' });
    const d = parseData(JSON.stringify({ version: 3, subjects: [subj], tasks: [mk('a', 's1'), mk('b', 'gone')], notes: [] }));
    expect(d.tasks.map((t) => t.subjectId)).toEqual(['s1', null]);
  });
  it('migrates v2 files by adding task descriptions', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1, subjectId: null };
    const d = parseData(JSON.stringify({ version: 2, subjects: [], tasks: [t], notes: [] }));
    expect(d.version).toBe(CURRENT_VERSION);
    expect(d.tasks[0].description).toBe('');
  });
  it('rejects data from a newer version', () => {
    expect(() => parseData(JSON.stringify({ version: CURRENT_VERSION + 1 }))).toThrow(/newer/);
  });
  it('rejects corrupt json', () => {
    expect(() => parseData('{nope')).toThrow();
    expect(() => parseData('42')).toThrow();
  });
});

describe('ymd', () => {
  it('pads month and day in local time', () => {
    expect(ymd(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('formatDue', () => {
  const now = new Date(2026, 10, 20); // Friday, Nov 20 2026
  const f = (due: string) => formatDue(due, now, 'en-US');
  it('uses Today and Tomorrow with the date', () => {
    expect(f('2026-11-20')).toBe('Today, Nov 20');
    expect(f('2026-11-21')).toBe('Tomorrow, Nov 21');
  });
  it('uses the day name and date within the next week', () => {
    expect(f('2026-11-22')).toBe('Sunday, Nov 22');
    expect(f('2026-11-26')).toBe('Thursday, Nov 26');
  });
  it('uses the plain date from a week away and for past dates', () => {
    expect(f('2026-11-27')).toBe('Nov 27');
    expect(f('2026-11-18')).toBe('Nov 18');
  });
  it('only shows the year when it is not the current year', () => {
    expect(f('2027-01-05')).toBe('Jan 5, 2027');
    expect(f('2025-12-31')).toBe('Dec 31, 2025');
    expect(f('2026-12-31')).toBe('Dec 31');
  });
  it('shows the day name across a year boundary', () => {
    expect(formatDue('2027-01-02', new Date(2026, 11, 30), 'en-US')).toBe('Saturday, Jan 2');
  });
});
