import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MemoryWorkspace } from './memorydisk';

// A stand-in for the Rust side: the workspace folder in memory (see memorydisk.ts), plus the pictures.
const mem = new MemoryWorkspace();
const disk = mem.files;
const calls: string[] = [];
const pruned: Record<string, string[]>[] = [];
const images = new Map<string, Uint8Array>(); // `${dir}/${name}` -> bytes
const invokeMock = vi.fn(async (cmd: string, args?: any, opts?: any): Promise<any> => {
  calls.push(cmd);
  switch (cmd) {
    case 'prune_pictures': pruned.push(args.keep); return 0;
    case 'save_picture': images.set(`${decodeURIComponent(opts.headers['x-dir'])}/${opts.headers['x-name']}`, args); return;
    case 'read_picture': { const b = images.get(`${args.dir}/${args.name}`); if (!b) throw new Error('missing'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
    case 'read_workspace': return mem.read();
    case 'read_legacy': return mem.readLegacy();
    case 'finish_migration': return mem.finishMigration();
    case 'migrate_files': return mem.migrateFiles(args.items);
    case 'write_workspace': return mem.write(args.renames, args.changes);
    default: return '';
  }
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: (cmd: string, args?: any, opts?: any) => invokeMock(cmd, args, opts) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask: vi.fn(), open: vi.fn(), save: vi.fn() }));

const { store } = await import('./store.svelte');
const { history } = await import('./undo.svelte');

const reset = () => { store.subjects = []; store.tasks = []; store.notes = []; store.folders = []; store.events = []; store.attachments = []; };
const keys = () => [...disk.keys()].sort();

beforeEach(() => {
  disk.clear();
  images.clear();
  pruned.length = 0;
  mem.legacy = '';
  calls.length = 0;
  invokeMock.mockClear();
  history.clear();
  reset();
});

describe('the workspace folder', () => {
  it('starts empty, then saves each subject into its own folder', async () => {
    await store.init();
    expect(store.workspace.error).toBe('');
    const s = store.addSubject('Chemistry');
    store.addTask('Read ch 4', null, s);
    const n = store.addNote(s);
    store.notes.find((x) => x.id === n)!.title = 'Lab 3';
    store.notes.find((x) => x.id === n)!.body = 'hello';
    store.addDate(s, 'Exam', '2026-12-10');
    expect(await store.workspace.flush()).toBe(true);
    expect(keys()).toEqual(['Chemistry/dates.json', 'Chemistry/notes/Lab 3.md', 'Chemistry/subject.json', 'Chemistry/tasks.json', 'Miscellaneous/subject.json', 'vega.json']);
    expect(disk.get('Chemistry/notes/Lab 3.md')).toContain('hello');
  });

  it('writes only what changed', async () => {
    await store.init();
    const s = store.addSubject('Math');
    store.addTask('a', null, s);
    await store.workspace.flush();
    invokeMock.mockClear();
    store.addTask('b', null, s);
    await store.workspace.flush();
    const write = invokeMock.mock.calls.find((c) => c[0] === 'write_workspace')![1];
    expect(write.changes.map((c: any) => c.path)).toEqual(['Math/tasks.json']);
    invokeMock.mockClear();
    store.save();
    await store.workspace.flush();
    expect(invokeMock.mock.calls.some((c) => c[0] === 'write_workspace')).toBe(false); // nothing to write
  });

  it('renames a subject\'s folder and removes the files of what is deleted', async () => {
    await store.init();
    const s = store.addSubject('Math');
    const n = store.addNote(s);
    store.notes.find((x) => x.id === n)!.title = 'Algebra';
    await store.workspace.flush();
    store.updateSubject(store.subjects.find((x) => x.id === s)!, { name: 'Maths' });
    await store.workspace.flush();
    expect(keys().filter((k) => k.startsWith('Math'))).toEqual(['Maths/notes/Algebra.md', 'Maths/subject.json']);
    store.removeNote(n);
    await store.workspace.flush();
    expect(keys().filter((k) => k.startsWith('Math'))).toEqual(['Maths/subject.json']);
  });

  it('loads what is on disk at launch, keeping the order', async () => {
    await store.init();
    store.addSubject('Zed');
    store.addSubject('Alpha');
    await store.workspace.flush();
    reset();
    await store.init();
    expect(store.subjects.map((s) => s.name)).toEqual(['Miscellaneous', 'Zed', 'Alpha']);
  });

  it('refresh picks up changes made outside, and says when nothing changed', async () => {
    await store.init();
    const s = store.addSubject('Math');
    await store.workspace.flush();
    expect(await store.workspace.refresh()).toBe('same');

    disk.set('Math/notes/From elsewhere.md', 'written in another editor\n');
    disk.set('Math/tasks.json', JSON.stringify([{ id: 't1', title: 'Added outside', due: null, done: false, created: 1, description: '', repeat: null }]));
    expect(await store.workspace.refresh()).toBe('updated');
    expect(store.tasks.map((t) => t.title)).toEqual(['Added outside']);
    expect(store.notes.map((n) => n.title)).toEqual(['From elsewhere']);
    expect(store.notes[0].subjectId).toBe(s);
    expect(await store.workspace.flush()).toBe(true); // the new note got an id, which is saved back
    expect(disk.get('Math/notes/From elsewhere.md')).toContain('id: "');

    disk.delete('Math/tasks.json');
    expect(await store.workspace.refresh()).toBe('updated');
    expect(store.tasks).toEqual([]);
  });

  it('refresh saves pending edits first instead of losing them', async () => {
    await store.init();
    const s = store.addSubject('Math');
    await store.workspace.flush();
    store.addTask('typed just now', null, s); // saved by refresh, not yet by the timer
    expect(await store.workspace.refresh()).toBe('same');
    expect(disk.get('Math/tasks.json')).toContain('typed just now');
    expect(store.tasks.map((t) => t.title)).toEqual(['typed just now']);
  });

  it('refuses to guess when a file is damaged, and does not write over it', async () => {
    disk.set('vega.json', JSON.stringify({ version: 7, subjects: [{ id: 'a', dir: 'Math' }] }));
    disk.set('Math/subject.json', JSON.stringify({ id: 'a', name: 'Math' }));
    disk.set('Math/tasks.json', '{broken');
    await store.init();
    expect(store.workspace.error).toMatch(/Math\/tasks.json/);
    store.addTask('x', null, 'a');
    expect(await store.workspace.flush()).toBe(true);
    expect(disk.get('Math/tasks.json')).toBe('{broken');
    expect(await store.workspace.refresh()).toBe('failed');
  });

  it('moves the old single file into folders, and keeps going if it is run twice', async () => {
    mem.legacy = JSON.stringify({
      version: 6,
      subjects: [{ id: 's1', name: 'History', color: '#8ab4ff', created: 1 }],
      tasks: [{ id: 't1', title: 'Essay', due: null, done: false, created: 1, subjectId: 's1', description: '', repeat: null }, { id: 't2', title: 'Loose', due: null, done: false, created: 1, subjectId: null, description: '', repeat: null }],
      notes: [{ id: 'n1', title: 'Rome', body: 'SPQR', updated: 5, subjectId: 's1', folderId: null }],
      folders: [], events: [],
      attachments: [{ id: 'a1', subjectId: 's1', kind: 'file', name: 'old.pdf', size: 3, added: 1 }]
    });
    await store.init();
    expect(store.workspace.error).toBe('');
    expect(keys()).toEqual([
      'History/attachments.json', 'History/notes/Rome.md', 'History/subject.json', 'History/tasks.json',
      'Miscellaneous/subject.json', 'Miscellaneous/tasks.json', 'vega.json'
    ]);
    expect(JSON.parse(disk.get('History/attachments.json')!)[0].name).toBe('moved-a1.pdf');
    expect(calls.indexOf('finish_migration')).toBeGreaterThan(calls.lastIndexOf('write_workspace'));
    expect(mem.legacy).toBe(''); // set aside only after everything was written
    // the next launch reads the folders
    reset();
    await store.init();
    expect(store.subjects.map((s) => s.name)).toEqual(['History', 'Miscellaneous']);
    expect(store.tasks.map((t) => t.title).sort()).toEqual(['Essay', 'Loose']);
  });

  it('leaves the old file alone if writing the folders fails', async () => {
    mem.legacy = JSON.stringify({ version: 6, subjects: [{ id: 's1', name: 'History', color: '#fff', created: 1 }], tasks: [], notes: [], folders: [], events: [], attachments: [] });
    const real = invokeMock.getMockImplementation()!;
    invokeMock.mockImplementation(async (cmd, args) => { if (cmd === 'write_workspace') throw new Error('disk full'); return real(cmd, args); });
    await store.init();
    expect(store.workspace.error).toMatch(/disk full/);
    expect(mem.legacy).not.toBe('');
    invokeMock.mockImplementation(real);
  });

});

describe('when saving and reading go wrong or overlap', () => {
  /** Runs `hook` just before the named command, once, then lets the fake disk do its work. */
  const before = (cmd: string, hook: () => void | Promise<void>) => {
    const real = invokeMock.getMockImplementation()!;
    let done = false;
    invokeMock.mockImplementation(async (c, args, opts) => {
      if (c === cmd && !done) { done = true; await hook(); }
      return real(c, args, opts);
    });
    return () => invokeMock.mockImplementation(real);
  };

  it('a failed write is reported, leaves the folder as it was, and is retried by the next save', async () => {
    await store.init();
    const s = store.addSubject('Math');
    store.addTask('keep me', null, s);
    const restore = before('write_workspace', () => { throw new Error('disk full'); });
    expect(await store.workspace.flush()).toBe(false);
    expect(store.workspace.status).toBe('error');
    expect(store.workspace.error).toMatch(/Could not save: .*disk full/);
    expect(keys()).toEqual([]);
    expect(await store.workspace.flush()).toBe(true);
    restore();
    expect(store.workspace.status).toBe('saved');
    expect(store.workspace.error).toBe('');
    expect(disk.get('Math/tasks.json')).toContain('keep me');
  });

  it('refresh does not replace what was edited while it was reading', async () => {
    await store.init();
    const s = store.addSubject('Math');
    await store.workspace.flush();
    const restore = before('read_workspace', () => {
      disk.set('Math/notes/Outside.md', 'from elsewhere\n');
      store.addTask('typed during the read', null, s);
    });
    expect(await store.workspace.refresh()).toBe('busy');
    restore();
    expect(store.notes).toEqual([]); // the outside change was not taken yet
    expect(store.tasks.map((t) => t.title)).toEqual(['typed during the read']); // and the edit was not lost
    expect(await store.workspace.flush()).toBe(true);
    expect(disk.get('Math/tasks.json')).toContain('typed during the read');
  });

  it('writes the index last, after the deletes, so a save that stops halfway never points at missing things', async () => {
    await store.init();
    const old = store.addSubject('Old');
    const n = store.addNote(old);
    store.notes.find((x) => x.id === n)!.title = 'Gone soon';
    await store.workspace.flush();
    store.removeNote(n);
    const s = store.addSubject('New');
    store.addTask('t', null, s);
    invokeMock.mockClear();
    await store.workspace.flush();
    const { changes } = invokeMock.mock.calls.find((c) => c[0] === 'write_workspace')![1];
    const paths = changes.map((c: any) => c.path);
    expect(paths[paths.length - 1]).toBe('vega.json');
    expect(changes.findIndex((c: any) => c.content === null)).toBeLessThan(changes.findIndex((c: any) => c.content !== null));
  });

  it('an edit made while a save is being written stays waiting, and is written by the next save', async () => {
    await store.init();
    const s = store.addSubject('Math');
    await store.workspace.flush();
    store.addTask('first', null, s);
    const restore = before('write_workspace', () => { store.addTask('late', null, s); });
    expect(await store.workspace.flush()).toBe(true);
    restore();
    expect(store.workspace.status).toBe('pending'); // not "saved": the late edit is still waiting
    expect(disk.get('Math/tasks.json')).toContain('first');
    expect(disk.get('Math/tasks.json')).not.toContain('late');
    expect(await store.workspace.flush()).toBe(true);
    expect(disk.get('Math/tasks.json')).toContain('late');
    expect(store.workspace.status).toBe('saved');
  });
});

describe('pictures in notes', () => {
  const png = new Uint8Array([137, 80, 78, 71, 9, 8, 7]);
  const uri = `data:image/png;base64,${btoa(String.fromCharCode(...png))}`;
  const settle = () => new Promise((r) => setTimeout(r, 20));

  it('stores a picture in the subject\'s images folder and finds it again', async () => {
    await store.init();
    const s = store.addSubject('Math & Physics');
    const src = await store.pictures.add(s, png, 'image/png');
    expect(src).toMatch(/^images\/[0-9a-f]{16}\.png$/);
    expect([...images.keys()]).toEqual([`Math & Physics/${src.slice('images/'.length)}`]);
    expect(await store.pictures.add(s, png, 'image/png')).toBe(src); // the same picture, the same file
    expect(await store.pictures.url(s, src)).toMatch(/^blob:/);
    expect(await store.pictures.url(s, 'images/0000000000000000.png')).toBeNull();
    expect(await store.pictures.url(s, 'https://x.test/a.png')).toBeNull();
  });

  it('moves pictures out of older notes at launch', async () => {
    disk.set('vega.json', JSON.stringify({ version: 7, subjects: [{ id: 's', dir: 'Math' }] }));
    disk.set('Math/subject.json', JSON.stringify({ id: 's', name: 'Math', color: '#8ab4ff', created: 1 }));
    disk.set('Math/notes/A.md', `---\nid: "n"\ntitle: "A"\nupdated: 5\n---\nhi ![p](${uri})\n`);
    await store.init();
    await settle();
    await store.workspace.flush();
    const body = store.notes.find((n) => n.id === 'n')!.body;
    expect(body).toMatch(/^hi !\[p\]\(images\/[0-9a-f]{16}\.png\)\n$/);
    expect(images.size).toBe(1);
    expect(disk.get('Math/notes/A.md')).toMatch(/\]\(\.\.\/\.images\/[0-9a-f]{16}\.png\)/);
    expect(disk.get('Math/notes/A.md')).not.toContain('data:image');
  });


  it('asks for unused pictures to be trashed once the notes are saved, keeping the ones still linked', async () => {
    await store.init();
    const s = store.addSubject('Math');
    const a = await store.pictures.add(s, png, 'image/png');
    const n = store.addNote(s);
    store.notes.find((x) => x.id === n)!.body = `![p](${a})`;
    await store.workspace.flush();
    pruned.length = 0;
    await store.pruneImages();
    expect(pruned).toEqual([{ Math: [a.slice('images/'.length)] }]);
    store.notes.find((x) => x.id === n)!.body = 'no picture now';
    await store.workspace.flush();
    pruned.length = 0;
    await store.pruneImages();
    expect(pruned).toEqual([{ Math: [] }]); // nothing is used any more
  });

  it('does not prune while there are unsaved changes', async () => {
    await store.init();
    const s = store.addSubject('Math');
    store.addNote(s);
    pruned.length = 0;
    await store.pruneImages();
    expect(pruned).toEqual([]);
  });
});

describe('saving notes', () => {
  it('holds a note edit until a save is asked for, instead of writing on every keystroke', async () => {
    store.saveNotesAtOnce = false;
    await store.init();
    const s = store.addSubject('Math');
    const id = store.addNote(s);
    await store.workspace.flush();
    const note = store.notes.find((n) => n.id === id)!;
    note.body = 'typed';
    store.touchNote(note);
    await new Promise((r) => setTimeout(r, 400));
    expect([...disk.values()].some((v) => v.includes('typed'))).toBe(false);
    await store.workspace.flush();
    expect([...disk.values()].some((v) => v.includes('typed'))).toBe(true);
  });

  it('saves after a short pause when set to save as you type', async () => {
    store.saveNotesAtOnce = true;
    await store.init();
    const s = store.addSubject('Math');
    const id = store.addNote(s);
    await store.workspace.flush();
    const note = store.notes.find((n) => n.id === id)!;
    note.body = 'typed now';
    store.touchNote(note);
    await new Promise((r) => setTimeout(r, 500));
    expect([...disk.values()].some((v) => v.includes('typed now'))).toBe(true);
  });
});
