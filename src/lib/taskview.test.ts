import { describe, expect, it } from 'vitest';
import type { Subject, Task } from './model';
import { NONE, openProjects, taskView, type ViewOptions } from './taskview';

const subjects = [{ id: 'a', name: 'Art', color: '#111111' }, { id: 'b', name: 'Bio', color: '#222222' }] as Subject[];
const task = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, due: null, done: false, created: 1, subjectId: 'a', description: '', ...o }) as Task;
const opts = (o: Partial<ViewOptions> = {}): ViewOptions => ({ show: 'active', sort: 'due', desc: false, group: 'none', today: '2026-12-10', ...o });
const ids = (ts: Task[]) => ts.map((t) => t.id);

describe('taskView', () => {
  it('sorts by due day with undated last, and completed tasks sink', () => {
    const all = [task('none'), task('late', { due: '2026-12-20' }), task('soon', { due: '2026-12-11' }), task('done', { due: '2026-12-01', done: true })];
    expect(ids(taskView(all, subjects, opts({ show: 'all' })).tasks)).toEqual(['soon', 'late', 'none', 'done']);
    expect(ids(taskView(all, subjects, opts({ show: 'all', desc: true })).tasks)).toEqual(['late', 'soon', 'none', 'done']);
  });

  it('shows active, done or all', () => {
    const all = [task('x'), task('y', { done: true })];
    expect(ids(taskView(all, subjects, opts()).tasks)).toEqual(['x']);
    expect(ids(taskView(all, subjects, opts({ show: 'done' })).tasks)).toEqual(['y']);
  });

  it('keeps the task being edited even when a filter would hide it', () => {
    const all = [task('x', { done: true })];
    expect(taskView(all, subjects, opts({ keepOpen: 'x' })).tasks).toHaveLength(1);
  });

  it('sorts by subject in sidebar order, unassigned last', () => {
    const all = [task('n', { subjectId: null }), task('b1', { subjectId: 'b' }), task('a1', { subjectId: 'a' })];
    expect(ids(taskView(all, subjects, opts({ sort: 'subject' })).tasks)).toEqual(['a1', 'b1', 'n']);
  });

  it('inside one subject, sorting and grouping by subject fall back', () => {
    const v = taskView([task('x'), task('y', { subjectId: 'b' })], subjects, opts({ sort: 'subject', group: 'subject', subjectId: 'a' }));
    expect([v.sort, v.group, ids(v.tasks)]).toEqual(['due', 'none', ['x']]);
  });

  it('filters by subject, unassigned, a stale subject, a day (including steps) and search text', () => {
    const all = [task('a1'), task('b1', { subjectId: 'b' }), task('n', { subjectId: null }), task('p', { due: '2026-12-30', steps: [{ id: 's', title: 's', done: false, due: '2026-12-12' }] as never }), task('t', { title: 'Read Moby', description: 'whale' })];
    expect(ids(taskView(all, subjects, opts({ subjectFilter: 'b' })).tasks)).toEqual(['b1']);
    expect(ids(taskView(all, subjects, opts({ subjectFilter: NONE })).tasks)).toEqual(['n']);
    expect(taskView(all, subjects, opts({ subjectFilter: 'deleted' })).tasks).toHaveLength(5);
    expect(ids(taskView(all, subjects, opts({ date: '2026-12-12' })).tasks)).toEqual(['p']);
    expect(ids(taskView(all, subjects, opts({ query: 'whale' })).tasks)).toEqual(['t']);
  });

  it('groups by due day in calendar order with the undated group last, flagging overdue ones', () => {
    const all = [task('u'), task('late', { due: '2026-12-20' }), task('old', { due: '2026-12-01' })];
    const g = taskView(all, subjects, opts({ group: 'due' })).groups!;
    expect(g.map((x) => x.key)).toEqual(['2026-12-01', '2026-12-20', NONE]);
    expect(g.map((x) => x.overdue)).toEqual([true, false, false]);
  });

  it('groups by subject in sidebar order', () => {
    const all = [task('b1', { subjectId: 'b' }), task('a1'), task('n', { subjectId: null })];
    const g = taskView(all, subjects, opts({ group: 'subject', sort: 'subject' })).groups!;
    expect(g.map((x) => [x.label, x.color])).toEqual([['Art', '#111111'], ['Bio', '#222222'], ['No subject', undefined]]);
  });
});

describe('openProjects', () => {
  const step = (done: boolean) => ({ id: String(Math.random()), title: 's', done, due: null });
  it('keeps open Projects with a step left, soonest deadline first, and limits them', () => {
    const all = [
      task('later', { due: '2026-12-30', steps: [step(false)] }),
      task('sooner', { due: '2026-12-12', steps: [step(true), step(false)] }),
      task('allDone', { due: '2026-12-11', steps: [step(true)] }),
      task('empty', { steps: [] }),
      task('plain', { due: '2026-12-11' })
    ];
    expect(ids(openProjects(all))).toEqual(['sooner', 'later']);
    expect(ids(openProjects(all, 1))).toEqual(['sooner']);
  });
});
