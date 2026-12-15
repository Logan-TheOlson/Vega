import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryWorkspace } from './memorydisk';
import { CURRENT_VERSION, type Data, type Subject, type Task } from './model';
import { Workspace } from './workspace.svelte';

const empty = (): Data => ({ version: CURRENT_VERSION, subjects: [], tasks: [], notes: [], folders: [], events: [], attachments: [] });
const subject = (id: string, name: string): Subject => ({ id, name, color: '#8ab4ff', created: 1 });
const task = (id: string, title: string, subjectId: string): Task => ({ id, title, due: null, done: false, created: 1, subjectId, description: '', repeat: null });

let mem: MemoryWorkspace;
let data: Data;
let installs: Data[];
let furtherChange: boolean;
let saved: number;
let said: string[];
let ws: Workspace;
const keys = () => [...mem.files.keys()].sort();

beforeEach(() => {
  mem = new MemoryWorkspace();
  data = empty();
  installs = [];
  furtherChange = false;
  saved = 0;
  said = [];
  ws = new Workspace({
    disk: mem,
    snapshot: () => structuredClone(data),
    subjects: () => data.subjects,
    install: (d) => { data = d; installs.push(d); return furtherChange; },
    onSaved: () => { saved++; },
    notify: (m) => { said.push(m); }
  });
});

/** Runs `hook` just before the disk's `method`, once. */
function before<K extends 'read' | 'write'>(method: K, hook: () => void | Promise<void>) {
  const real = mem[method].bind(mem) as (...a: any[]) => Promise<any>;
  let done = false;
  (mem as any)[method] = async (...a: any[]) => { if (!done) { done = true; await hook(); } return real(...a); };
}

describe('reading', () => {
  it('reads an empty folder: loaded, nothing to save, the app given what was found', async () => {
    await ws.init();
    expect(ws.loaded).toBe(true);
    expect(ws.error).toBe('');
    expect(ws.status).toBe('saved');
    expect(installs).toHaveLength(1);
    expect(ws.writable).toBe(true);
  });

  it('gives the app what is on disk, and remembers each subject\'s folder', async () => {
    mem.files.set('vega.json', JSON.stringify({ version: 7, subjects: [{ id: 'a', dir: 'Maths' }] }));
    mem.files.set('Maths/subject.json', JSON.stringify({ id: 'a', name: 'Math', color: '#8ab4ff', created: 1 }));
    await ws.init();
    expect(data.subjects.map((s) => s.name)).toEqual(['Math']);
    expect(ws.diskDirFor('a')).toBe('Maths');
  });

  it('saves again when the app says it changed what it was given', async () => {
    furtherChange = true;
    await ws.init();
    expect(ws.status).toBe('pending');
    await ws.flush();
    expect(saved).toBe(1);
  });

  it('refuses to guess when a file is damaged: read-only, nothing written over it', async () => {
    mem.files.set('vega.json', JSON.stringify({ version: 7, subjects: [{ id: 'a', dir: 'Math' }] }));
    mem.files.set('Math/subject.json', JSON.stringify({ id: 'a', name: 'Math' }));
    mem.files.set('Math/tasks.json', '{broken');
    await ws.init();
    expect(ws.error).toMatch(/Math\/tasks.json/);
    expect(ws.writable).toBe(false);
    expect(ws.loaded).toBe(true);
    ws.changed();
    expect(ws.status).toBe('saved');
    expect(await ws.flush()).toBe(true);
    expect(mem.files.get('Math/tasks.json')).toBe('{broken');
    expect(await ws.refresh()).toBe('failed');
  });
});

describe('saving', () => {
  beforeEach(async () => {
    await ws.init();
    data.subjects = [subject('m', 'Math')];
    data.tasks = [task('t1', 'one', 'm')];
  });

  it('changed({ soon: false }) only waits; flush writes the tree and says so', async () => {
    ws.changed({ soon: false });
    expect(ws.status).toBe('pending');
    expect(keys()).toEqual([]);
    expect(await ws.flush()).toBe(true);
    expect(keys()).toEqual(['Math/subject.json', 'Math/tasks.json', 'vega.json']);
    expect(ws.status).toBe('saved');
    expect(saved).toBe(1);
    expect(ws.diskDirFor('m')).toBe('Math');
  });

  it('writes only what changed, and nothing when nothing did', async () => {
    ws.changed({ soon: false });
    await ws.flush();
    const write = vi.spyOn(mem, 'write');
    data.tasks.push(task('t2', 'two', 'm'));
    ws.changed({ soon: false });
    await ws.flush();
    expect(write.mock.calls[0][1].map((c) => c.path)).toEqual(['Math/tasks.json']);
    write.mockClear();
    ws.changed({ soon: false });
    await ws.flush();
    expect(write).not.toHaveBeenCalled();
  });

  it('renames a subject\'s folder and deletes the files of what is gone', async () => {
    ws.changed({ soon: false });
    await ws.flush();
    data.subjects[0].name = 'Maths';
    data.tasks = [];
    ws.changed({ soon: false });
    await ws.flush();
    expect(keys().filter((k) => k.startsWith('Math'))).toEqual(['Maths/subject.json']);
  });

  describe('with the clock', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('changed() saves after a short pause, and a second change moves the pause', async () => {
      ws.changed();
      await vi.advanceTimersByTimeAsync(299);
      expect(keys()).toEqual([]);
      ws.changed();
      await vi.advanceTimersByTimeAsync(299);
      expect(keys()).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(keys()).toContain('vega.json');
    });

    it('changed({ soon: false }) is not written by the pause', async () => {
      ws.changed({ soon: false });
      await vi.advanceTimersByTimeAsync(5000);
      expect(keys()).toEqual([]);
    });
  });

  it('a failed write is reported, leaves the folder as it was, and is retried by the next flush', async () => {
    ws.changed({ soon: false });
    before('write', () => { throw new Error('disk full'); });
    expect(await ws.flush()).toBe(false);
    expect(ws.status).toBe('error');
    expect(ws.error).toMatch(/Could not save: .*disk full/);
    expect(keys()).toEqual([]);
    expect(saved).toBe(0);
    expect(await ws.flush()).toBe(true);
    expect(ws.status).toBe('saved');
    expect(ws.error).toBe('');
  });

  it('writes the index last, after the deletes', async () => {
    ws.changed({ soon: false });
    await ws.flush();
    data.subjects.push(subject('p', 'Physics'));
    data.tasks = [task('t9', 'new', 'p')];
    ws.changed({ soon: false });
    const write = vi.spyOn(mem, 'write');
    await ws.flush();
    const changes = write.mock.calls[0][1];
    expect(changes[changes.length - 1].path).toBe('vega.json');
    expect(changes.findIndex((c) => c.content === null)).toBeLessThan(changes.findIndex((c) => c.content !== null));
  });

  it('an edit made during the write stays waiting and is written by the next flush', async () => {
    ws.changed({ soon: false });
    before('write', () => { data.tasks.push(task('t2', 'late', 'm')); ws.changed({ soon: false }); });
    await ws.flush();
    expect(ws.status).toBe('pending');
    expect(mem.files.get('Math/tasks.json')).not.toContain('late');
    await ws.flush();
    expect(mem.files.get('Math/tasks.json')).toContain('late');
    expect(ws.status).toBe('saved');
  });

  it('settled means loaded, writable and nothing waiting', async () => {
    expect(ws.settled).toBe(true);
    ws.changed({ soon: false });
    expect(ws.settled).toBe(false);
    await ws.flush();
    expect(ws.settled).toBe(true);
    expect(new Workspace({ disk: mem, snapshot: empty, subjects: () => [], install: () => false }).settled).toBe(false); // not read yet
  });
});

describe('refreshing', () => {
  beforeEach(async () => {
    await ws.init();
    data.subjects = [subject('m', 'Math')];
    ws.changed({ soon: false });
    await ws.flush();
    installs.length = 0;
  });

  it('says so when nothing changed, and does not touch the app\'s data', async () => {
    expect(await ws.refresh()).toBe('same');
    expect(installs).toHaveLength(0);
  });

  it('takes in changes made outside', async () => {
    mem.files.set('Math/tasks.json', JSON.stringify([task('x', 'from outside', 'm')]));
    expect(await ws.refresh()).toBe('updated');
    expect(data.tasks.map((t) => t.title)).toEqual(['from outside']);
  });

  it('saves again when the app changed what it was given', async () => {
    mem.files.set('Math/tasks.json', JSON.stringify([task('x', 'from outside', 'm')]));
    furtherChange = true;
    expect(await ws.refresh()).toBe('updated');
    expect(ws.status).toBe('pending');
  });

  it('saves pending edits first instead of losing them', async () => {
    data.tasks = [task('t', 'typed just now', 'm')];
    ws.changed({ soon: false });
    expect(await ws.refresh()).toBe('same');
    expect(mem.files.get('Math/tasks.json')).toContain('typed just now');
  });

  it('keeps edits made while it was reading, and does not take in the outside change yet', async () => {
    before('read', () => {
      mem.files.set('Math/tasks.json', JSON.stringify([task('x', 'from outside', 'm')]));
      ws.changed({ soon: false });
    });
    expect(await ws.refresh()).toBe('busy');
    expect(installs).toHaveLength(0);
  });

  it('reports a folder it could not read, and carries on', async () => {
    before('read', () => { throw new Error('gone'); });
    expect(await ws.refresh()).toBe('failed');
    expect(said[0]).toMatch(/Could not read the folder: .*gone/);
    expect(ws.writable).toBe(true);
  });
});

describe('the old single file', () => {
  const old = (attachments: object[] = []) => JSON.stringify({
    version: 6,
    subjects: [{ id: 's1', name: 'History', color: '#8ab4ff', created: 1 }],
    tasks: [{ id: 't1', title: 'Essay', due: null, done: false, created: 1, subjectId: 's1', description: '', repeat: null }],
    notes: [], folders: [], events: [], attachments
  });

  it('is written into folders first, and set aside only after', async () => {
    mem.legacy = old([{ id: 'a1', subjectId: 's1', kind: 'file', name: 'old.pdf', size: 3, added: 1 }]);
    const order: string[] = [];
    const write = mem.write.bind(mem), finish = mem.finishMigration.bind(mem);
    mem.write = async (...a) => { order.push('write'); return write(...a); };
    mem.finishMigration = async () => { order.push('finish'); return finish(); };
    await ws.init();
    expect(ws.error).toBe('');
    expect(keys()).toEqual(['History/attachments.json', 'History/subject.json', 'History/tasks.json', 'vega.json']);
    expect(order[order.length - 1]).toBe('finish');
    expect(order.lastIndexOf('write')).toBeLessThan(order.indexOf('finish'));
    expect(mem.legacy).toBe('');
    expect(data.attachments[0].name).toBe('moved-a1.pdf'); // the app was given the new file names
    expect(JSON.parse(mem.files.get('History/attachments.json')!)[0].name).toBe('moved-a1.pdf');
  });

  it('is left alone if the folders cannot be written, and the app stays read-only', async () => {
    mem.legacy = old();
    before('write', () => { throw new Error('disk full'); });
    await ws.init();
    expect(ws.error).toMatch(/disk full/);
    expect(mem.legacy).not.toBe('');
    expect(ws.writable).toBe(false);
  });
});

describe('folders', () => {
  it('chooses a folder for a subject that is not on disk yet, apart from the others', async () => {
    await ws.init();
    data.subjects = [subject('a', 'Math'), subject('b', 'Math')];
    const [a, b] = [ws.dirFor('a'), ws.dirFor('b')];
    expect(a).not.toBe(b);
    expect(ws.dirFor('a')).toBe(a);
    expect(ws.diskDirFor('a')).toBeUndefined();
    ws.changed({ soon: false });
    await ws.flush();
    expect(ws.diskDirFor('a')).toBe(a);
    expect(ws.diskDirFor('b')).toBe(b);
  });

  it('plans folders for incoming subjects around the ones in use, and adopts the plan', async () => {
    await ws.init();
    data.subjects = [subject('a', 'Math')];
    ws.dirFor('a');
    const plan = ws.planDirs([subject('x', 'Math'), subject('a', 'Math')]);
    expect(plan.get('a')).toBe(ws.dirFor('a'));
    expect(plan.get('x')).not.toBe(plan.get('a'));
    ws.adoptDirs(plan);
    data.subjects = [subject('x', 'Math'), subject('a', 'Math')];
    expect(ws.dirFor('x')).toBe(plan.get('x'));
  });
});

describe('serial', () => {
  it('runs one piece of disk work at a time, in order, even after one fails', async () => {
    const log: string[] = [];
    const slow = (name: string, fail = false) => ws.serial(async () => {
      log.push(`start ${name}`);
      await new Promise((r) => setTimeout(r, 5));
      log.push(`end ${name}`);
      if (fail) throw new Error(name);
    });
    const results = await Promise.allSettled([slow('a', true), slow('b'), slow('c')]);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
  });

  it('setLocation goes through it', async () => {
    const set = vi.spyOn(mem, 'setLocation');
    await ws.setLocation('/somewhere');
    expect(set).toHaveBeenCalledWith('/somewhere');
  });
});
