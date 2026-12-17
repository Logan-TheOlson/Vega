import { describe, expect, it } from 'vitest';
import { applyTicks, buildSnapshot, parseInbox } from './snapshot';
import type { Subject, SubjectEvent, Task } from '../../../src/lib/model';

const subj: Subject[] = [{ id: 's1', name: 'Math', color: '#123456', created: 0 }];
const task = (o: Partial<Task>): Task => ({ id: 't', title: 'x', due: null, done: false, created: 0, subjectId: null, description: 'private notes', repeat: null, ...o });
const ev = (o: Partial<SubjectEvent>): SubjectEvent => ({ id: 'e', subjectId: 's1', title: 'Exam', date: '2026-12-20', time: null, repeat: null, ...o });
const snap = (tasks: Task[], events: SubjectEvent[] = [], days = 14) => buildSnapshot({ subjects: subj, tasks, events }, '2026-12-16', days, 1);

describe('buildSnapshot', () => {
  it('skips done tasks, puts overdue first and undated last', () => {
    const s = snap([task({ id: 'c', due: null }), task({ id: 'b', due: '2026-12-18' }), task({ id: 'a', due: '2026-12-10' }), task({ id: 'd', done: true, due: '2026-12-01' })]);
    expect(s.tasks.map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });
  it('carries the subject name and color but no note text', () => {
    const s = snap([task({ subjectId: 's1', due: '2026-12-17', dueTime: '09:30' })]);
    expect(s.tasks[0]).toMatchObject({ subject: 'Math', color: '#123456', dueTime: '09:30' });
    expect(JSON.stringify(s)).not.toContain('private notes');
  });
  it('shows a project as its next open step', () => {
    const p = task({ id: 'p', title: 'Essay', due: '2026-12-30', steps: [{ id: 'a', title: 'Outline', done: true, due: '2026-12-17' }, { id: 'b', title: 'Draft', done: false, due: '2026-12-22' }] });
    expect(snap([p]).tasks).toEqual([expect.objectContaining({ id: 'p', stepId: 'b', title: 'Draft', project: 'Essay', due: '2026-12-22' })]);
  });
  it('lists dates inside the window only, repeats included, oldest first', () => {
    const s = snap([], [ev({ id: 'far', date: '2027-02-01' }), ev({ id: 'late', date: '2026-12-25' }), ev({ id: 'soon', date: '2026-12-16', time: '08:00' }),
      ev({ id: 'rep', date: '2026-12-01', repeat: { unit: 'week', every: 1, days: [1] } })]);
    expect(s.dates.map((d) => `${d.id}@${d.date}`)).toEqual(['soon@2026-12-16', 'rep@2026-12-21', 'late@2026-12-25', 'rep@2026-12-28']);
  });
  it('honors the window length', () => {
    expect(snap([], [ev({ date: '2026-12-25' })], 7).dates).toEqual([]);
  });
});

describe('parseInbox', () => {
  it('reads ticks and skips bad lines', () => {
    expect(parseInbox('{"task":"a"}\nnope\n\n{"task":"b","step":"s"}\n{"x":1}\n')).toEqual([{ task: 'a', step: null }, { task: 'b', step: 's' }]);
  });
});

describe('applyTicks', () => {
  const fake = (tasks: Task[]) => { const ticked: string[] = []; return { tasks, ticked, tick: (t: string, s: string | null) => ticked.push(`${t}/${s}`) }; };
  it('ticks open tasks and steps, once', () => {
    const f = fake([task({ id: 'a' }), task({ id: 'p', steps: [{ id: 's', title: 's', done: false, due: null }] })]);
    expect(applyTicks([{ task: 'a', step: null }, { task: 'a', step: null }, { task: 'p', step: 's' }], { ...f, tick: (t, s) => { f.tick(t, s); f.tasks.find((x) => x.id === t)!.done = true; } })).toBe(2);
    expect(f.ticked).toEqual(['a/null', 'p/s']);
  });
  it('ignores gone, done, unknown-step and whole-project ticks', () => {
    const f = fake([task({ id: 'd', done: true }), task({ id: 'p', steps: [{ id: 's', title: 's', done: true, due: null }, { id: 'u', title: 'u', done: false, due: null }] })]);
    expect(applyTicks([{ task: 'gone', step: null }, { task: 'd', step: null }, { task: 'p', step: 's' }, { task: 'p', step: 'nope' }, { task: 'p', step: null }], f)).toBe(0);
    expect(f.ticked).toEqual([]);
  });
});
