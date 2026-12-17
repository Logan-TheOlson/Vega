import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => '' }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask: vi.fn(), open: vi.fn(), save: vi.fn() }));

const { nav } = await import('./nav.svelte');
const { store, MISC_ID } = await import('./store.svelte');
const { layoutStore } = await import('./layout.svelte');

describe('asking to see the modules', () => {
  it('counts every ask, so asking again for the same module still gets noticed', () => {
    const before = nav.modulesRequest;
    nav.openModules('figure');
    nav.openModules('figure');
    expect(nav.modulesRequest).toBe(before + 2);
    expect(nav.modulesFocus).toBe('figure');
  });
  it('can ask for the page alone', () => {
    nav.openModules('figure');
    nav.openModules();
    expect(nav.modulesFocus).toBeNull();
  });
});

describe('asking to see a Task, Note or Date', () => {
  let math: string, bio: string;
  beforeEach(() => {
    vi.useFakeTimers();
    nav.reveal = null;
    store.tasks = []; store.notes = []; store.events = []; store.subjects = [];
    math = store.addSubject('Math');
    bio = store.addSubject('Bio');
  });

  it('names the subject that holds it, and the panel for it comes to the front', () => {
    const id = store.addEvent(math, 'Midterm', '2026-12-10');
    expect(nav.show('date', id)).toBe(math);
    expect(layoutStore.isHidden('dates')).toBe(false);
    const group = layoutStore.layout.columns.flatMap((c) => c.groups).find((g) => g.panels.includes('dates'));
    expect(group?.active).toBe('dates');
  });

  it('hands the request only to a panel of the subject that holds it, once', () => {
    const id = store.addEvent(math, 'Midterm', '2026-12-10');
    nav.show('date', id);
    expect(nav.take('date', bio)).toBeNull();
    expect(nav.take('task', math)).toBeNull();
    expect(nav.take('date', math)).toBe(id);
    expect(nav.take('date', math)).toBeNull();
  });

  it('does nothing for something that no longer exists', () => {
    expect(nav.show('task', 'gone')).toBeNull();
    expect(nav.reveal).toBeNull();
  });

  it('a Note with no subject belongs to the catch-all subject', () => {
    const id = store.addNote(MISC_ID);
    store.notes.find((n) => n.id === id)!.subjectId = null;
    expect(nav.show('note', id)).toBe(MISC_ID);
    expect(nav.take('note', MISC_ID)).toBe(id);
  });
});
