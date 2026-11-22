import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => '') }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask: vi.fn(), open: vi.fn(), save: vi.fn() }));

const { store } = await import('./store.svelte');
import type { Repeat } from './model';

const titles = () => store.tasks.map((t) => t.title);

beforeEach(() => {
  vi.useFakeTimers();
  store.dismissToast();
  store.tasks = [];
  store.subjects = [];
  store.notes = [];
  for (const t of ['a', 'b', 'c', 'd']) store.addTask(t, null);
  store.tasks.reverse(); // addTask puts new tasks first; make the order a, b, c, d
});

describe('undo', () => {
  it('restores a deleted task in its original position', () => {
    store.removeTask(store.tasks[1].id);
    expect(titles()).toEqual(['a', 'c', 'd']);
    expect(store.toast?.message).toBe('Task deleted');
    expect(store.undo()).toBe(true);
    expect(titles()).toEqual(['a', 'b', 'c', 'd']);
    expect(store.toast).toBeNull();
  });

  it('restores cleared completed tasks to their old positions', () => {
    store.tasks[1].done = true;
    store.tasks[3].done = true;
    store.clearDone();
    expect(titles()).toEqual(['a', 'c']);
    expect(store.toast?.message).toBe('2 completed tasks cleared');
    store.undo();
    expect(titles()).toEqual(['a', 'b', 'c', 'd']);
    expect(store.tasks[1].done).toBe(true);
  });

  it('does nothing and reports no toast when there is nothing to clear', () => {
    store.clearDone();
    expect(store.toast).toBeNull();
    expect(store.undo()).toBe(false);
  });

  it('restores a deleted subject and re-links its tasks', () => {
    const id = store.addSubject('Math');
    store.tasks[0].subjectId = id;
    store.tasks[2].subjectId = id;
    store.removeSubject(id);
    expect(store.subjects).toHaveLength(0);
    expect(store.tasks.every((t) => t.subjectId === null)).toBe(true);
    store.undo();
    expect(store.subjects.map((s) => s.name)).toEqual(['Math']);
    expect(store.tasks.map((t) => t.subjectId)).toEqual([id, null, id, null]);
  });

  it('restores a deleted note', () => {
    store.addNote();
    const n = store.notes[0];
    n.title = 'Keep me';
    store.removeNote(n.id);
    expect(store.notes).toHaveLength(0);
    store.undo();
    expect(store.notes.map((x) => x.title)).toEqual(['Keep me']);
  });

  it('only the most recent delete can be undone', () => {
    store.removeTask(store.tasks[0].id); // a
    store.removeTask(store.tasks[0].id); // b
    store.undo();
    expect(titles()).toEqual(['b', 'c', 'd']);
    expect(store.undo()).toBe(false);
  });

  it('the toast disappears by itself', () => {
    store.removeTask(store.tasks[0].id);
    vi.advanceTimersByTime(6100);
    expect(store.toast).toBeNull();
    expect(store.undo()).toBe(false);
  });
});

describe('repeating tasks', () => {
  beforeEach(() => vi.setSystemTime(new Date(2026, 10, 20, 12))); // Friday, Nov 20 2026

  const W = (...days: number[]): Repeat => ({ unit: 'week', every: 1, days });
  const add = (due: string | null, repeat: Repeat | null) => {
    store.tasks = [];
    store.addTask('Lab', due, null, 'notes', repeat);
    return store.tasks[0];
  };

  it('gives a repeating task without a due date its first matching day', () => {
    expect(add(null, W(1))?.due).toBe('2026-11-23'); // next Monday
    expect(add(null, W(5))?.due).toBe('2026-11-20'); // today is a Friday
  });

  it('completing a repeating task creates the next occurrence', () => {
    const t = add('2026-11-23', W(1, 3));
    store.toggleTask(t);
    expect(store.tasks).toHaveLength(2);
    const next = store.tasks.find((x) => x.id === t.nextId)!;
    expect(next.due).toBe('2026-11-25'); // Mon -> Wed
    expect(next).toMatchObject({ title: 'Lab', description: 'notes', done: false, repeat: W(1, 3) });
    expect(t.done).toBe(true);
    expect(store.toast?.message).toContain('Wed');
  });

  it('monthly tasks keep their day across short months', () => {
    const t = add('2026-11-30', { unit: 'month', every: 1, days: [30] });
    store.toggleTask(t);
    const dec = store.tasks.find((x) => x.id === t.nextId)!;
    expect(dec.due).toBe('2026-12-30');
    expect(dec.repeat).toEqual({ unit: 'month', every: 1, days: [30] });
  });

  it('stops repeating after the end date', () => {
    // Wednesdays until Dec 9: Dec 2 -> Dec 9 is still allowed, then the series ends
    const t = add('2026-12-02', { unit: 'week', every: 1, days: [3], until: '2026-12-09' });
    store.toggleTask(t);
    const next = store.tasks.find((x) => x.id === t.nextId)!;
    expect(next.due).toBe('2026-12-09');
    expect(next.repeat?.until).toBe('2026-12-09'); // the end date carries over
    store.toggleTask(next);
    expect(store.tasks).toHaveLength(2); // no third task
    expect(store.toast?.message).toContain('last one');
    store.undo();
    expect(next.done).toBe(false);
  });

  it('an end date on the very next date still allows it, and one before it stops at once', () => {
    const t = add('2026-12-02', { unit: 'day', every: 1, until: '2026-12-03' });
    store.toggleTask(t);
    expect(store.tasks).toHaveLength(2); // Dec 3 is on the end date, so it is created
    const u = add('2026-12-02', { unit: 'day', every: 1, until: '2026-12-02' });
    store.toggleTask(u);
    expect(store.tasks).toHaveLength(1); // nothing after Dec 2
  });

  it('does not repeat a task that has no repeat', () => {
    const t = add('2026-11-23', null);
    store.toggleTask(t);
    expect(store.tasks).toHaveLength(1);
    expect(store.toast).toBeNull();
  });

  it('never schedules the next occurrence in the past', () => {
    const t = add('2026-11-06', W(5)); // due two weeks ago
    store.toggleTask(t);
    expect(store.tasks.find((x) => x.id === t.nextId)!.due).toBe('2026-11-27');
  });

  it('un-ticking removes the unfinished next occurrence, and re-ticking makes just one', () => {
    const t = add('2026-11-23', W(1));
    store.toggleTask(t);
    store.toggleTask(t); // un-tick
    expect(store.tasks).toHaveLength(1);
    expect(t.nextId).toBeNull();
    store.toggleTask(t);
    expect(store.tasks).toHaveLength(2);
  });

  it('Undo on the toast un-ticks the task', () => {
    const t = add('2026-11-23', W(1));
    store.toggleTask(t);
    store.undo();
    expect(t.done).toBe(false);
    expect(store.tasks).toHaveLength(1);
  });

  it('keeps the next occurrence if it was already completed', () => {
    const t = add('2026-11-23', W(1));
    store.toggleTask(t);
    const next = store.tasks.find((x) => x.id === t.nextId)!;
    next.done = true;
    store.toggleTask(t); // un-tick the first
    expect(store.tasks).toHaveLength(2);
  });
});
