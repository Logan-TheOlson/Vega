import { describe, expect, it } from 'vitest';
import type { SubjectEvent, Task } from './model';
import { buildTimeline } from './timeline';

const T = '2026-11-20'; // a Friday
const task = (id: string, due: string | null, extra: Partial<Task> = {}): Task => ({ id, title: id, due, done: false, created: 1, subjectId: 's', description: '', repeat: null, ...extra });
const event = (id: string, date: string, time: string | null = null, repeat: SubjectEvent['repeat'] = null): SubjectEvent => ({ id, subjectId: 's', title: id, date, time, repeat });
const shape = (g: ReturnType<typeof buildTimeline>) => g.map((x) => `${x.key}: ${x.items.map((i) => (i.kind === 'task' ? i.task.id : i.event.id)).join(',')}`);

describe('buildTimeline', () => {
  it('puts late tasks first, then each day that has something', () => {
    const g = buildTimeline(
      [task('late1', '2026-11-18'), task('late2', '2026-11-10'), task('today', '2026-11-20'), task('later', '2026-11-25')],
      [event('exam', '2026-11-23', '09:30')],
      T, 14
    );
    expect(shape(g)).toEqual(['overdue: late2,late1', '2026-11-20: today', '2026-11-23: exam', '2026-11-25: later']);
    expect(g[0].overdue).toBe(true);
  });

  it('mixes tasks and dates on the same day: all-day dates, timed dates by time, then tasks', () => {
    const g = buildTimeline(
      [task('hw', '2026-11-23')],
      [event('lab', '2026-11-23', '14:00'), event('deadline', '2026-11-23'), event('lecture', '2026-11-23', '10:00')],
      T, 14
    );
    expect(shape(g)).toEqual(['2026-11-23: deadline,lecture,lab,hw']);
  });

  it('expands repeating dates into each occurrence inside the window', () => {
    const lecture = event('lecture', '2026-09-07', '10:00', { unit: 'week', every: 1, days: [1, 3] });
    expect(shape(buildTimeline([], [lecture], T, 7))).toEqual(['2026-11-23: lecture', '2026-11-25: lecture']);
  });

  it('respects the window and leaves out finished tasks, undated tasks and past dates', () => {
    const g = buildTimeline(
      [task('far', '2026-12-31'), task('done', '2026-11-21', { done: true }), task('undated', null), task('edge', '2026-11-27')],
      [event('past', '2026-11-01'), event('edge-event', '2026-11-27')],
      T, 7
    );
    expect(shape(g)).toEqual(['2026-11-27: edge-event,edge']);
  });

  it('is empty when nothing is coming up', () => {
    expect(buildTimeline([], [], T, 14)).toEqual([]);
  });

  it('crosses month and year ends', () => {
    expect(shape(buildTimeline([task('ny', '2027-01-02')], [], '2026-12-30', 7))).toEqual(['2027-01-02: ny']);
  });
});
