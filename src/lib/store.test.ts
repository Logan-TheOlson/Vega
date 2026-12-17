import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn(async (cmd: string, args?: any): Promise<any> => {
  if (cmd === 'add_file') {
    if (String(args.source).includes('boom')) throw new Error('disk full');
    return { name: String(args.source).split('/').pop(), size: 1234 };
  }
  return '';
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: (cmd: string, args?: any) => invokeMock(cmd, args) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ ask: vi.fn(), open: vi.fn(), save: vi.fn() }));

const { store, MISC_ID } = await import('./store.svelte');
const { history } = await import('./undo.svelte');
import type { Repeat } from './model';

/** Lets the queued disk calls run. */
const settle = () => vi.advanceTimersByTimeAsync(0);
const titles = () => store.tasks.map((t) => t.title);

beforeEach(() => {
  vi.useFakeTimers();
  history.clear();
  store.tasks = [];
  store.subjects = [];
  store.notes = [];
  store.folders = [];
  store.events = [];
  store.attachments = [];
  invokeMock.mockClear();
  for (const t of ['a', 'b', 'c', 'd']) store.addTask(t, null);
  store.tasks.reverse(); // addTask puts new tasks first; make the order a, b, c, d
});

describe('undo', () => {
  it('restores a deleted task in its original position', () => {
    store.removeTask(store.tasks[1].id);
    expect(titles()).toEqual(['a', 'c', 'd']);
    expect(history.toast?.message).toBe('Task deleted');
    expect(history.undo()).toBe(true);
    expect(titles()).toEqual(['a', 'b', 'c', 'd']);
    expect(history.toast?.message).toBe('Undone');
  });

  it('restores cleared completed tasks to their old positions', () => {
    store.tasks[1].done = true;
    store.tasks[3].done = true;
    store.clearDone();
    expect(titles()).toEqual(['a', 'c']);
    expect(history.toast?.message).toBe('2 completed tasks cleared');
    history.undo();
    expect(titles()).toEqual(['a', 'b', 'c', 'd']);
    expect(store.tasks[1].done).toBe(true);
  });

  it('does nothing and reports no toast when there is nothing to clear', () => {
    store.clearDone();
    expect(history.toast).toBeNull();
    expect(history.undo()).toBe(false);
  });

  it('restores a deleted subject and re-links its tasks', () => {
    const id = store.addSubject('Math');
    store.tasks[0].subjectId = id;
    store.tasks[2].subjectId = id;
    store.removeSubject(id);
    expect(store.subjects.map((s) => s.id)).toEqual([MISC_ID]);
    expect(store.tasks.every((t) => t.subjectId === MISC_ID)).toBe(true);
    history.undo();
    expect(store.subjects.map((s) => s.name)).toEqual(['Miscellaneous', 'Math']);
    expect(store.tasks.map((t) => t.subjectId)).toEqual([id, MISC_ID, id, MISC_ID]);
  });

  it('deletes a subject with all of its contents when asked, and Undo brings them back', () => {
    const id = store.addSubject('Math');
    store.tasks[0].subjectId = id;
    const note = store.addNote(id);
    const folder = store.addFolder('F', { kind: 'root', subjectId: id })!;
    const other = store.tasks.length;
    store.removeSubject(id, true);
    expect(store.tasks.some((t) => t.subjectId === id)).toBe(false);
    expect(store.tasks).toHaveLength(other - 1);
    expect(store.notes.find((n) => n.id === note)).toBeUndefined();
    expect(store.folder(folder)).toBeUndefined();
    history.undo();
    expect(store.tasks).toHaveLength(other);
    expect(store.tasks.filter((t) => t.subjectId === id)).toHaveLength(1);
    expect(store.notes.find((n) => n.id === note)?.subjectId).toBe(id);
    expect(store.folder(folder)?.subjectId).toBe(id);
  });

  it('restores a deleted note', () => {
    store.addNote();
    const n = store.notes[0];
    n.title = 'Keep me';
    store.removeNote(n.id);
    expect(store.notes).toHaveLength(0);
    history.undo();
    expect(store.notes.map((x) => x.title)).toEqual(['Keep me']);
  });

  it('undoes deletes one at a time, most recent first', () => {
    store.removeTask(store.tasks[0].id); // a
    store.removeTask(store.tasks[0].id); // b
    history.undo();
    expect(titles()).toEqual(['b', 'c', 'd']);
    history.undo();
    expect(titles()).toEqual(['a', 'b', 'c', 'd']);
    expect(history.undo()).toBe(false);
  });

  it('still undoes after the message has gone', () => {
    store.removeTask(store.tasks[0].id);
    vi.advanceTimersByTime(6100);
    expect(history.toast).toBeNull();
    expect(history.undo()).toBe(true);
    expect(titles()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('undoes ticking a task, and ticking a step', () => {
    store.toggleTask(store.tasks[0]);
    expect(store.tasks[0].done).toBe(true);
    history.undo();
    expect(store.tasks[0].done).toBe(false);
    const t = store.tasks[1];
    store.addStep(t, 'one');
    store.toggleStep(t, t.steps![0]);
    expect([t.steps![0].done, t.done]).toEqual([true, true]);
    history.undo();
    expect([t.steps![0].done, t.done]).toEqual([false, false]);
  });

  it('one tick is one undo, for a task and for a step', () => {
    history.clear();
    store.toggleTask(store.tasks[0]);
    expect(history.undo()).toBe(true);
    expect(history.undo()).toBe(false);
    const t = store.tasks[1];
    store.addStep(t, 'one');
    store.toggleStep(t, t.steps![0]);
    expect(history.undo()).toBe(true);
    expect(history.undo()).toBe(false);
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
    expect(history.toast?.message).toContain('Wed');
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
    expect(history.toast?.message).toContain('last one');
    history.undo();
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
    expect(history.toast).toBeNull();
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
    history.undo();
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

describe('subject hubs', () => {
  it('notes can belong to a subject', () => {
    const subject = store.addSubject('Math');
    const id = store.addNote(subject);
    expect(store.notes.find((n) => n.id === id)?.subjectId).toBe(subject);
    const plain = store.addNote();
    expect(store.notes.find((n) => n.id === plain)?.subjectId).toBe(MISC_ID);
  });

  it('keeps a date\'s end after its start when it is edited', () => {
    const s = store.addSubject('Math');
    const id = store.addEvent(s, 'Lecture', '2026-12-10', '09:00', null, '10:00');
    store.updateDate(id, { endTime: '08:00' });
    expect(store.events[0].endTime).toBeUndefined();
    store.updateDate(id, { endTime: '11:00' });
    expect(store.events[0].endTime).toBe('11:00');
    store.updateDate(id, { time: '11:30' });
    expect(store.events[0].endTime).toBeUndefined();
    store.updateDate(id, { endTime: '12:00', time: null });
    expect(store.events[0].time).toBeNull();
    expect(store.events[0].endTime).toBeUndefined();
  });

  it('drops a blank description or color from a date', () => {
    const s = store.addSubject('Math');
    const id = store.addEvent(s, 'Quiz', '2026-12-10', null, null, null, 'bring a pencil', '#112233');
    store.updateDate(id, { description: '  ', color: null });
    expect(store.events[0]).not.toHaveProperty('description');
    expect(store.events[0]).not.toHaveProperty('color');
  });

  it('clearing a task\'s due day clears its time, and a repeat gets a day to start from', () => {
    const id = store.addTask('Read', '2026-12-05', MISC_ID, '', null, undefined, '08:00');
    store.updateTask(id, { due: null });
    expect(store.tasks[0].due).toBeNull();
    expect(store.tasks[0].dueTime).toBeUndefined();
    store.updateTask(id, { repeat: { every: 1, unit: 'week' } });
    expect(store.tasks[0].due).not.toBeNull();
  });

  it('adds, edits and deletes a date, with undo', () => {
    const s = store.addSubject('Math');
    const id = store.addEvent(s, 'Midterm', '2026-12-10', '09:30');
    expect(store.events).toHaveLength(1);
    store.updateDate(id, { title: 'Midterm 1' });
    expect(store.events[0].title).toBe('Midterm 1');
    store.removeEvent(id);
    expect(store.events).toHaveLength(0);
    expect(history.toast?.message).toBe('Date deleted');
    history.undo();
    expect(store.events[0]).toMatchObject({ title: 'Midterm 1', date: '2026-12-10', time: '09:30' });
  });

  it('adds links, fixing up bare addresses and refusing nonsense', () => {
    const s = store.addSubject('Math');
    expect(store.addLink(s, 'Canvas', 'https://canvas.example.edu/course/1')).toBe(true);
    expect(store.addLink(s, '', 'example.com/lectures/')).toBe(true);
    expect(store.addLink(s, 'Prof', 'prof@school.edu')).toBe(true);
    expect(store.addLink(s, '', '   ')).toBe(false);
    expect(store.addLink(s, '', 'not a link at all')).toBe(false);
    const links = store.attachments.map((a) => (a.kind === 'link' ? [a.name, a.url] : []));
    expect(links).toEqual([
      ['Canvas', 'https://canvas.example.edu/course/1'],
      ['example.com/lectures', 'https://example.com/lectures/'],
      ['Prof', 'mailto:prof@school.edu']
    ]);
  });

  it('copies files in and reports the ones that fail', async () => {
    const s = store.addSubject('Math');
    await store.addFiles(s, ['/home/me/syllabus.pdf', '/home/me/boom.pdf', '/home/me/slides.pptx']);
    expect(store.attachments.map((a) => (a.kind === 'file' ? a.name : ''))).toEqual(['syllabus.pdf', 'slides.pptx']);
    expect(store.attachments[0]).toMatchObject({ kind: 'file', size: 1234, subjectId: s });
    expect(history.toast?.message).toContain('Could not add 1 file');
    expect(history.toast?.message).toContain('disk full');
  });

  it('removing a file moves it to the trash and Undo brings it back', async () => {
    const s = store.addSubject('Math');
    await store.addFiles(s, ['/x/a.pdf']);
    const id = store.attachments[0].id;
    invokeMock.mockClear();
    store.removeAttachment(id);
    await settle();
    expect(store.attachments).toHaveLength(0);
    expect(invokeMock).toHaveBeenCalledWith('trash_file', { dir: 'Math', name: 'a.pdf' });
    history.undo();
    await settle();
    expect(store.attachments).toHaveLength(1);
    expect(invokeMock).toHaveBeenCalledWith('restore_file', { dir: 'Math', name: 'a.pdf' });
  });

  it('removing a link needs no file call', () => {
    const s = store.addSubject('Math');
    store.addLink(s, 'Canvas', 'https://example.com');
    invokeMock.mockClear();
    store.removeAttachment(store.attachments[0].id);
    expect(invokeMock).not.toHaveBeenCalled();
    history.undo();
    expect(store.attachments).toHaveLength(1);
  });

  it('opens files and links through the right commands, and reports failures', async () => {
    const s = store.addSubject('Math');
    store.addLink(s, 'Canvas', 'https://example.com');
    await store.addFiles(s, ['/x/a.pdf']);
    const [link, file] = store.attachments;
    invokeMock.mockClear();
    await store.openAttachment(link);
    await store.openAttachment(file);
    expect(invokeMock).toHaveBeenCalledWith('open_link', { url: 'https://example.com' });
    expect(invokeMock).toHaveBeenCalledWith('open_file', { dir: 'Math', name: 'a.pdf' });
    invokeMock.mockRejectedValueOnce(new Error('the file is missing'));
    await store.openAttachment(file);
    expect(history.toast?.message).toContain('missing');
  });

  it('deleting a subject keeps tasks and notes but removes its dates and files, and Undo restores all of it', async () => {
    const s = store.addSubject('Math');
    store.addTask('hw', null, s);
    const note = store.addNote(s);
    store.addEvent(s, 'Exam', '2026-12-10');
    store.addLink(s, 'Canvas', 'https://example.com');
    await store.addFiles(s, ['/x/a.pdf']);
    invokeMock.mockClear();

    store.removeSubject(s);
    expect(store.subjects.map((x) => x.id)).toEqual([MISC_ID]);
    expect(store.tasks[0].subjectId).toBe(MISC_ID);
    expect(store.notes.find((n) => n.id === note)?.subjectId).toBe(MISC_ID);
    expect(store.events).toHaveLength(0);
    expect(store.attachments).toHaveLength(0);
    await settle();
    expect(invokeMock).toHaveBeenCalledWith('trash_file', { dir: 'Math', name: 'a.pdf' });

    history.undo();
    await settle();
    expect(store.subjects.map((x) => x.name)).toEqual(['Miscellaneous', 'Math']);
    expect(store.tasks[0].subjectId).toBe(s);
    expect(store.notes.find((n) => n.id === note)?.subjectId).toBe(s);
    expect(store.events).toHaveLength(1);
    expect(store.attachments).toHaveLength(2);
    expect(invokeMock).toHaveBeenCalledWith('restore_file', { dir: 'Math', name: 'a.pdf' });
  });
});

describe('moving things on the calendar', () => {
  const day = (id: string) => store.events.find((e) => e.id === id)!;
  const project = () => {
    const id = store.addTask('Paper', '2026-12-20', null, '', null, [{ id: 'a', title: 'Outline', done: false, due: null }, { id: 'b', title: 'Draft', done: false, due: null }]);
    const t = store.tasks.find((x) => x.id === id)!;
    store.respread(t);
    return t;
  };
  beforeEach(() => { vi.setSystemTime(new Date('2026-12-01T12:00:00')); history.clear(); });

  it('moves a date to another day and time, and Undo puts it back', () => {
    const id = store.addEvent(store.addSubject('Math'), 'Quiz', '2026-12-10', '09:00', null, '10:00');
    store.moveDate(id, { date: '2026-12-12', time: '14:00', endTime: '15:00' });
    expect(day(id)).toMatchObject({ date: '2026-12-12', time: '14:00', endTime: '15:00' });
    history.undo();
    expect(day(id)).toMatchObject({ date: '2026-12-10', time: '09:00', endTime: '10:00' });
  });

  it('keeps the end time unless told otherwise, and null takes it away', () => {
    const id = store.addEvent(store.addSubject('Math'), 'Quiz', '2026-12-10', '09:00', null, '10:00');
    store.moveDate(id, { date: '2026-12-11' });
    expect(day(id).endTime).toBe('10:00');
    store.moveDate(id, { endTime: null });
    expect(day(id).endTime).toBeUndefined();
    history.undo();
    expect(day(id).endTime).toBe('10:00');
  });

  it('does nothing for a date that is gone', () => {
    store.moveDate('nope', { date: '2026-12-12' });
    expect(history.undo()).toBe(false);
  });

  it('gives a task another due day, and Undo puts it back', () => {
    const id = store.addTask('Read', '2026-12-05');
    store.setDue(id, null, '2026-12-07');
    expect(store.tasks.find((t) => t.id === id)!.due).toBe('2026-12-07');
    history.undo();
    expect(store.tasks.find((t) => t.id === id)!.due).toBe('2026-12-05');
  });

  it('moving a project\'s deadline spreads its steps again, keeping the ones set by hand, and Undo restores them all', () => {
    const t = project();
    t.steps![1].due = '2026-12-05'; // set by hand
    delete t.steps![1].auto;
    const before = JSON.parse(JSON.stringify(t.steps));
    store.setDue(t.id, null, '2026-12-30');
    expect(t.due).toBe('2026-12-30');
    expect(t.steps![0]).toMatchObject({ due: '2026-12-30', auto: true }); // the one step still to spread lands on the new deadline
    expect(t.steps![1].due).toBe('2026-12-05');
    history.undo();
    expect(t.due).toBe('2026-12-20');
    expect(t.steps).toEqual(before);
  });

  it('a step moved to another day counts as set by hand, so a later spread leaves it', () => {
    const t = project();
    expect(t.steps![0].auto).toBe(true);
    store.setDue(t.id, 'a', '2026-12-03');
    expect(t.steps![0].due).toBe('2026-12-03');
    expect(t.steps![0].auto).toBeUndefined();
    store.setDue(t.id, null, '2026-12-30');
    expect(t.steps![0].due).toBe('2026-12-03');
    history.undo();
    history.undo();
    expect(t.steps![0]).toMatchObject({ auto: true });
    expect(t.due).toBe('2026-12-20');
  });

  it('does nothing for a task or step that is gone', () => {
    const t = project();
    store.setDue('nope', null, '2026-12-30');
    store.setDue(t.id, 'nope', '2026-12-30');
    expect(history.undo()).toBe(false);
  });

  it('ticks a task or a step by its id, each as one change', () => {
    const t = project();
    store.tick(t.id, 'a');
    expect(t.steps![0].done).toBe(true);
    store.tick(t.id, null);
    expect(t.done).toBe(true);
    history.undo();
    expect(t.done).toBe(false);
    history.undo();
    expect(t.steps![0].done).toBe(false);
    expect(history.undo()).toBe(false);
  });

  it('ticks nothing for an id that is gone', () => {
    store.tick('nope', null);
    store.tick(project().id, 'nope');
    expect(history.undo()).toBe(false);
  });
});

describe('note folders', () => {
  it('makes folders at the top of a subject and inside other folders', () => {
    const s = store.addSubject('Physics');
    const a = store.addFolder('Week 1', { kind: 'root', subjectId: s })!;
    const b = store.addFolder('Labs', { kind: 'folder', id: a })!;
    expect(store.folder(b)).toMatchObject({ parentId: a, subjectId: s });
    expect(store.addFolder('x', { kind: 'folder', id: 'missing' })).toBeNull();
  });
  it('a new note in a folder takes the folder\'s subject', () => {
    const s = store.addSubject('Physics');
    const f = store.addFolder('F', { kind: 'root', subjectId: s })!;
    const id = store.addNote(null, f);
    const n = store.notes.find((x) => x.id === id)!;
    expect(n).toMatchObject({ folderId: f, subjectId: s });
  });
  it('moving a folder moves its notes, and refuses loops', () => {
    const s1 = store.addSubject('A');
    const s2 = store.addSubject('B');
    const f = store.addFolder('F', { kind: 'root', subjectId: s1 })!;
    const g = store.addFolder('G', { kind: 'folder', id: f })!;
    const n = store.addNote(null, g);
    expect(store.moveFolderTo(f, { kind: 'folder', id: g })).toBe(false);
    expect(store.moveFolderTo(f, { kind: 'root', subjectId: s2 })).toBe(true);
    expect(store.notes.find((x) => x.id === n)!.subjectId).toBe(s2);
    expect(store.folder(g)!.subjectId).toBe(s2);
  });
  it('deleting a folder removes everything in it, and Undo brings it back', () => {
    const f = store.addFolder('F', { kind: 'root', subjectId: null })!;
    const g = store.addFolder('G', { kind: 'folder', id: f })!;
    store.addNote(null, g);
    store.addNote(null, null);
    store.removeFolder(f);
    expect(store.folders).toEqual([]);
    expect(store.notes.length).toBe(1);
    expect(history.toast?.message).toContain('1 note');
    history.undo();
    expect(store.folders.length).toBe(2);
    expect(store.notes.length).toBe(2);
  });
  it('deleting a subject moves its folders to Miscellaneous, and Undo puts them back', () => {
    const s = store.addSubject('Physics');
    const f = store.addFolder('F', { kind: 'root', subjectId: s })!;
    const n = store.addNote(null, f);
    store.removeSubject(s);
    expect(store.folder(f)!.subjectId).toBe(MISC_ID);
    expect(store.notes.find((x) => x.id === n)).toMatchObject({ subjectId: MISC_ID, folderId: f });
    history.undo();
    expect(store.folder(f)!.subjectId).toBe(s);
    expect(store.notes.find((x) => x.id === n)!.subjectId).toBe(s);
  });
  it('renames a folder, ignoring an empty name', () => {
    const f = store.addFolder('F', { kind: 'root', subjectId: null })!;
    store.renameFolder(f, '  Week 2 ');
    store.renameFolder(f, '   ');
    expect(store.folder(f)!.name).toBe('Week 2');
  });
});

describe('Miscellaneous', () => {
  it('collects tasks, notes and folders that have no subject, and creates itself for them', () => {
    store.subjects = [];
    store.tasks = [];
    store.notes = [];
    store.folders = [];
    store.addTask('loose', null);
    const n = store.addNote();
    expect(store.subjects.map((s) => s.id)).toEqual([MISC_ID]);
    expect(store.subjects[0].name).toBe('Miscellaneous');
    expect(store.tasks[0].subjectId).toBe(MISC_ID);
    expect(store.notes.find((x) => x.id === n)!.subjectId).toBe(MISC_ID);
  });
  it('is made on startup even when nothing needs it, and only once', () => {
    store.subjects = [];
    store.adoptStrays(true);
    store.adoptStrays(true);
    expect(store.subjects.filter((s) => s.id === MISC_ID)).toHaveLength(1);
  });
  it('is not created when nothing needs it', () => {
    store.subjects = [];
    store.tasks = [];
    store.notes = [];
    store.folders = [];
    store.save();
    expect(store.subjects).toHaveLength(0);
  });
  it("can't be deleted", () => {
    store.adoptStrays(true);
    store.removeSubject(MISC_ID);
    expect(store.subjects.some((s) => s.id === MISC_ID)).toBe(true);
  });
});

describe('projects', () => {
  const project = () => {
    const id = store.addTask('Paper', '2026-12-20', null, '', null, [{ id: 'a', title: 'Outline', done: false, due: null }]);
    return store.tasks.find((t) => t.id === id)!;
  };
  it('is a task with steps, and never repeats', () => {
    const id = store.addTask('Paper', '2026-12-20', null, '', { unit: 'day', every: 1 }, []);
    const t = store.tasks.find((x) => x.id === id)!;
    expect(t.steps).toEqual([]);
    expect(t.repeat).toBeNull();
  });
  it('finishes with the last step and reopens when one is un-ticked', () => {
    const t = project();
    store.addStep(t, 'Draft');
    store.toggleStep(t, t.steps![0]);
    expect(t.done).toBe(false);
    store.toggleStep(t, t.steps![1]);
    expect(t.done).toBe(true);
    store.toggleStep(t, t.steps![0]);
    expect(t.done).toBe(false);
  });
  it('reopens a finished project when a step is added, and finishes it when the last open step is removed', () => {
    const t = project();
    store.toggleStep(t, t.steps![0]);
    expect(t.done).toBe(true);
    store.addStep(t, '  Edit  ');
    expect(t.done).toBe(false);
    expect(t.steps!.map((s) => s.title)).toEqual(['Outline', 'Edit']);
    store.removeStep(t, t.steps![1].id);
    expect(t.done).toBe(true);
    store.addStep(t, '   ');
    expect(t.steps).toHaveLength(1);
  });
  it('can be finished by hand with steps left, and turned back into a plain task', () => {
    const t = project();
    store.toggleTask(t);
    expect(t.done).toBe(true);
    expect(t.steps![0].done).toBe(false);
    store.setProject(t, false);
    expect('steps' in t).toBe(false);
    store.setProject(t, true);
    expect(t.steps).toEqual([]);
  });
});
