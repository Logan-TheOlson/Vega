import { describe, expect, it } from 'vitest';
import { CURRENT_VERSION, parseData, ymd } from './model';

describe('parseData', () => {
  it('returns empty data for a first run', () => {
    expect(parseData('')).toEqual({ version: CURRENT_VERSION, tasks: [], notes: [] });
  });
  it('migrates unversioned files', () => {
    const t = { id: 'a', title: 'x', due: null, done: false, created: 1 };
    const d = parseData(JSON.stringify({ tasks: [t] }));
    expect(d.version).toBe(CURRENT_VERSION);
    expect(d.tasks).toEqual([t]);
    expect(d.notes).toEqual([]);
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
