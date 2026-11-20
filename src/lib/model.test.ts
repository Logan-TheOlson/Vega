import { describe, expect, it } from 'vitest';
import { CURRENT_VERSION, parseData, ymd } from './model';

describe('parseData', () => {
  it('returns empty data for a first run', () => {
    expect(parseData('')).toEqual({ version: CURRENT_VERSION, subjects: [], tasks: [], notes: [] });
  });
  it('migrates unversioned files', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1 };
    const d = parseData(JSON.stringify({ tasks: [t] }));
    expect(d.version).toBe(CURRENT_VERSION);
    expect(d.tasks).toEqual([{ ...t, subjectId: null }]);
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
    const mk = (id: string, subjectId: string) => ({ id, title: id, due: null, done: false, created: 1, subjectId });
    const d = parseData(JSON.stringify({ version: 2, subjects: [subj], tasks: [mk('a', 's1'), mk('b', 'gone')], notes: [] }));
    expect(d.tasks.map((t) => t.subjectId)).toEqual(['s1', null]);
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
