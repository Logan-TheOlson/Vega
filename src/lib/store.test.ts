import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => '') }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask: vi.fn(), open: vi.fn(), save: vi.fn() }));

const { store } = await import('./store.svelte');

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
