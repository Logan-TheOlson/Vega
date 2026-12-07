import { describe, expect, it } from 'vitest';
import type { SubjectEvent, Task } from './model';
import { addDays, ago, recentNotes, todayView, weekStrip } from './today';

const task = (id: string, due: string | null, done = false, created = 0): Task =>
  ({ id, title: id, due, done, created, subjectId: null, description: '', repeat: null });
const event = (id: string, date: string, time: string | null = null, repeat: SubjectEvent['repeat'] = null): SubjectEvent =>
  ({ id, subjectId: 's', title: id, date, time, repeat });

describe('addDays', () => {
  it('crosses month, year and leap-day boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('todayView', () => {
  const today = '2026-11-25';
  it('splits tasks into overdue, today and upcoming, skipping done and undated ones', () => {
    const v = todayView(
      [task('late', '2026-11-20'), task('late-done', '2026-11-20', true), task('now', today), task('soon', '2026-11-27'), task('far', '2026-12-30'), task('none', null)],
      [], today
    );
    expect(v.overdue.map((t) => t.id)).toEqual(['late']);
    expect(v.today.tasks.map((t) => t.id)).toEqual(['now']);
    expect(v.upcoming.map((d) => d.date)).toEqual(['2026-11-27']);
    expect(v.upcoming[0].tasks.map((t) => t.id)).toEqual(['soon']);
  });
  it('sorts overdue tasks oldest first', () => {
    const v = todayView([task('b', '2026-11-22'), task('a', '2026-11-10')], [], today);
    expect(v.overdue.map((t) => t.id)).toEqual(['a', 'b']);
  });
  it('lists today\'s dates by time, including repeating ones', () => {
    const v = todayView([], [event('late', today, '15:00'), event('early', today, '08:00'), event('weekly', '2026-11-18', null, { unit: 'week', every: 1, days: [3] }), event('other', '2026-11-26')], today);
    expect(v.today.events.map((e) => e.id)).toEqual(['weekly', 'early', 'late']);
    expect(v.upcoming.map((d) => d.date)).toEqual(['2026-11-26', '2026-12-02']); // the weekly one comes round again
  });
  it('shows only days that have something, within the window', () => {
    const v = todayView([task('edge', '2026-12-02')], [event('out', '2026-12-03')], today, 7);
    expect(v.upcoming.map((d) => d.date)).toEqual(['2026-12-02']);
  });
  it('is empty when there is nothing', () => {
    const v = todayView([], [], today);
    expect(v.overdue).toEqual([]);
    expect(v.today.tasks).toEqual([]);
    expect(v.upcoming).toEqual([]);
  });
});

describe('project steps', () => {
  const proj = (steps: { id: string; due: string | null; done?: boolean }[]) =>
    ({ id: 'p', title: 'Paper', due: '2026-12-30', done: false, created: 0, subjectId: null, description: '', repeat: null,
      steps: steps.map((s) => ({ id: s.id, title: s.id, done: s.done ?? false, due: s.due })) }) as never;
  it('lists dated steps on their day, overdue ones apart, and skips finished steps', () => {
    const v = todayView([proj([{ id: 'late', due: '2026-12-08' }, { id: 'now', due: '2026-12-10' }, { id: 'soon', due: '2026-12-12' }, { id: 'ticked', due: '2026-12-10', done: true }, { id: 'undated', due: null }])], [], '2026-12-10');
    expect(v.overdueSteps.map((r) => r.step.id)).toEqual(['late']);
    expect(v.today.steps.map((r) => r.step.id)).toEqual(['now']);
    expect(v.upcoming.map((d) => d.steps.map((r) => r.step.id))).toEqual([['soon']]);
  });
});

describe('dayChip', () => {
  it('names a day for the Coming up card', async () => {
    const { dayChip } = await import('./today');
    expect(dayChip('2026-12-07', '2026-12-06')).toMatchObject({ n: 7, name: 'Tomorrow' });
    expect(dayChip('2026-12-09', '2026-12-06').name).toBe(new Date(2026, 11, 9).toLocaleDateString(undefined, { weekday: 'long' }));
    expect(dayChip('2026-12-20', '2026-12-06')).toMatchObject({ n: 20 });
  });
});

describe('dayItems', () => {
  it('puts all-day dates first, then timed things in order, then tasks with no time', async () => {
    const { dayItems } = await import('./today');
    const ev = (id: string, time: string | null) => ({ id, subjectId: 's', title: id, date: '2026-12-07', time, repeat: null }) as SubjectEvent;
    const tk = (id: string, dueTime?: string) => ({ id, title: id, due: '2026-12-07', done: false, created: 0, subjectId: 's', description: '', repeat: null, ...(dueTime && { dueTime }) }) as Task;
    const day = { date: '2026-12-07', events: [ev('late', '16:00'), ev('allday', null), ev('early', '09:00')], tasks: [tk('plain'), tk('noon', '12:00')], steps: [] };
    expect(dayItems(day).map((i) => i.id)).toEqual(['allday', 'early', 'noon', 'late', 'plain']);
  });
});

describe('weekStrip', () => {
  it('has seven days from today with counts', () => {
    const v = todayView([task('a', '2026-12-06'), task('b', '2026-12-08')], [event('e', '2026-12-08')], '2026-12-06');
    const w = weekStrip(v, '2026-12-06');
    expect(w.map((d) => d.n)).toEqual([6, 7, 8, 9, 10, 11, 12]);
    expect(w[0]).toMatchObject({ today: true, tasks: 1, events: 0 });
    expect(w[2]).toMatchObject({ tasks: 1, events: 1 });
  });
});

describe('recentNotes', () => {
  const note = (id: string, subjectId: string | null, updated: number) => ({ id, title: id, body: '', updated, subjectId, folderId: null });
  it('takes the newest note of each subject, up to the count', () => {
    const r = recentNotes([note('a1', 'a', 5), note('a2', 'a', 9), note('b1', 'b', 7), note('m', null, 6), note('c1', 'c', 1)], 3);
    expect(r.map((n) => n.id)).toEqual(['a2', 'b1', 'm']);
  });
});

describe('ago', () => {
  it('says it in a few words', () => {
    const now = Date.UTC(2026, 11, 6, 12);
    expect(ago(now - 20_000, now)).toBe('just now');
    expect(ago(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(ago(now - 30 * 3_600_000, now)).toBe('yesterday');
    expect(ago(now - 4 * 86_400_000, now)).toBe('4 days ago');
  });
});
