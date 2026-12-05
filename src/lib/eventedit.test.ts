import { describe, expect, it } from 'vitest';
import { applyScope, type Draft } from './eventedit';
import { eventOccurrences, type SubjectEvent } from './model';

const weekly = (o: Partial<SubjectEvent> = {}): SubjectEvent => ({ id: 'a', subjectId: 's', title: 'Lecture', date: '2026-12-01', time: '10:00', repeat: { unit: 'week', every: 1, days: [2] }, ...o });
const draft = (o: Partial<Draft> = {}): Draft => ({ title: 'Lecture', date: '2026-12-15', time: '10:00', endTime: null, description: '', color: null, repeat: { unit: 'week', every: 1, days: [2] }, ...o });
let n = 0;
const nid = () => `n${++n}`;
const occ = (e: SubjectEvent) => eventOccurrences(e, '2026-12-01', '2027-01-31');

describe('applyScope', () => {
  it('carries a description and color into the edited dates', () => {
    const out = applyScope([weekly()], 'a', 'this', '2026-12-15', draft({ description: 'Bring notes', color: '#ff8fb1' }), nid);
    expect(out[1]).toMatchObject({ description: 'Bring notes', color: '#ff8fb1' });
    const all = applyScope(out, 'a', 'all', '2026-12-08', draft({ date: '2026-12-08', description: '', color: null }), nid);
    expect(all[0].description).toBeUndefined();
    expect(all[0].color).toBeUndefined();
  });

  it('all: edits the whole series and shifts it with the occurrence', () => {
    const out = applyScope([weekly()], 'a', 'all', '2026-12-15', draft({ title: 'Seminar', date: '2026-12-16' }), nid);
    expect(out).toHaveLength(1);
    expect(out[0].title).toBe('Seminar');
    expect(out[0].date).toBe('2026-12-02'); // the series moved one day, like the occurrence
  });

  it('this: skips one occurrence and makes a one-off with the edits', () => {
    const out = applyScope([weekly()], 'a', 'this', '2026-12-15', draft({ title: 'Exam', time: '14:00', endTime: '15:30' }), nid);
    expect(out).toHaveLength(2);
    expect(out[0].exdates).toEqual(['2026-12-15']);
    expect(occ(out[0])).not.toContain('2026-12-15');
    expect(out[1]).toMatchObject({ title: 'Exam', date: '2026-12-15', time: '14:00', endTime: '15:30', repeat: null });
  });

  it('following: ends the old series the day before and starts a new one', () => {
    const out = applyScope([weekly()], 'a', 'following', '2026-12-15', draft({ time: '11:00' }), nid);
    expect(out).toHaveLength(2);
    expect(out[0].repeat?.until).toBe('2026-12-14');
    expect(occ(out[0])).toEqual(['2026-12-01', '2026-12-08']);
    expect(out[1].time).toBe('11:00');
    expect(occ(out[1])[0]).toBe('2026-12-15');
    expect(out[1].repeat?.until).toBeUndefined();
  });

  it('following on the first occurrence is the same as all', () => {
    const out = applyScope([weekly()], 'a', 'following', '2026-12-01', draft({ date: '2026-12-01', title: 'X' }), nid);
    expect(out).toHaveLength(1);
    expect(out[0].title).toBe('X');
  });

  it('a non-repeating date always edits in place', () => {
    const out = applyScope([weekly({ repeat: null })], 'a', 'this', '2026-12-01', draft({ date: '2026-12-03', repeat: null }), nid);
    expect(out).toHaveLength(1);
    expect(out[0].date).toBe('2026-12-03');
  });

  it('keeps the series end and skipped days on the right side of a split', () => {
    const base = weekly({ repeat: { unit: 'week', every: 1, days: [2], until: '2027-01-12' }, exdates: ['2026-12-08', '2026-12-29'] });
    const out = applyScope([base], 'a', 'following', '2026-12-15', draft({ repeat: base.repeat, time: '09:00' }), nid);
    expect(out[0].exdates).toEqual(['2026-12-08']);
    expect(out[1].exdates).toEqual(['2026-12-29']);
    expect(out[1].repeat?.until).toBe('2027-01-12');
  });

  it('delete: this, following, all', () => {
    expect(occ(applyScope([weekly()], 'a', 'this', '2026-12-08', null, nid)[0])).not.toContain('2026-12-08');
    const f = applyScope([weekly()], 'a', 'following', '2026-12-15', null, nid);
    expect(f).toHaveLength(1);
    expect(occ(f[0]).at(-1)).toBe('2026-12-08');
    expect(applyScope([weekly()], 'a', 'all', '2026-12-08', null, nid)).toHaveLength(0);
  });

  it('does not change the input', () => {
    const src = [weekly()];
    applyScope(src, 'a', 'following', '2026-12-15', draft(), nid);
    expect(src[0].repeat?.until).toBeUndefined();
  });
});
