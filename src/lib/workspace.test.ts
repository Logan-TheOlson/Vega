import { describe, expect, it } from 'vitest';
import paths from './fixtures/paths.json';
import { applyRenames, assignDirs, diffTree, fromTree, owned, renamesFor, safeName, sameTree, toTree, uniqueAttachmentNames, type Files } from './workspace';
import { CURRENT_VERSION, type Data } from './model';

const subject = (id: string, name: string) => ({ id, name, color: '#8ab4ff', created: 1 });
const data = (over: Partial<Data> = {}): Data => ({ version: CURRENT_VERSION, subjects: [], tasks: [], notes: [], folders: [], events: [], attachments: [], ...over });
const task = (id: string, subjectId: string | null, title = 'T') => ({ id, title, due: null, done: false, created: 1, subjectId, description: '', repeat: null });
const note = (id: string, subjectId: string, title: string, body = '', folderId: string | null = null) => ({ id, title, body, updated: 5, subjectId, folderId });

describe('names', () => {
  it('makes the folder names the shared fixture says (which the Rust side must also accept)', () => {
    for (const c of paths.safeNames) expect(safeName(c.input, 'Untitled'), c.input).toBe(c.safe);
  });

  it('makes names safe', () => {
    expect(safeName('Lab 3: results/draft', 'x')).toBe('Lab 3_ results_draft');
    expect(safeName('  ..hidden. ', 'x')).toBe('hidden');
    expect(safeName('', 'Untitled')).toBe('Untitled');
    expect(safeName('NUL', 'x')).toBe('_NUL');
    expect([...safeName('a'.repeat(200), 'x')].length).toBeLessThanOrEqual(80);
  });
  it('keeps subject folders stable and numbers clashes', () => {
    const subs = [subject('a', 'Math'), subject('b', 'math'), subject('c', 'Physics')];
    const dirs = assignDirs(subs, new Map());
    expect([...dirs.values()]).toEqual(['Math', 'math (2)', 'Physics']);
    // removing the first does not rename the second
    expect(assignDirs(subs.slice(1), dirs).get('b')).toBe('math (2)');
    // a rename gets a new folder, and shows up as a rename to make
    const renamed = assignDirs([subject('a', 'Algebra'), ...subs.slice(1)], dirs);
    expect(renamed.get('a')).toBe('Algebra');
    expect(renamesFor(dirs, renamed)).toEqual([['Math', 'Algebra']]);
  });
  it('never uses the folder of unused pictures either', () => {
    const subjects = [subject('a', 'Unused images'), subject('b', 'unused IMAGES')];
    expect([...assignDirs(subjects, new Map()).values()]).toEqual(['Unused images (2)', 'unused IMAGES (3)']);
  });

  it('never uses the index file name', () => {
    expect(assignDirs([subject('a', 'vega.json')], new Map()).get('a')).toBe('vega.json (2)');
  });
});

describe('toTree / fromTree', () => {
  const sample = () => {
    const subjects = [subject('s1', 'Chemistry'), subject('s2', 'History')];
    const folders = [
      { id: 'f1', name: 'Exams', parentId: null, subjectId: 's1', created: 0 },
      { id: 'f2', name: 'Old', parentId: 'f1', subjectId: 's1', created: 0 },
      { id: 'f3', name: 'Empty', parentId: null, subjectId: 's1', created: 0 }
    ];
    return data({
      subjects, folders,
      tasks: [task('t1', 's1', 'Read ch 4'), task('t2', 's2')],
      notes: [
        note('n1', 's1', 'Lab 3', '# Lab\n---\nsome text\n'),
        note('n2', 's1', 'Midterm: prep?', 'body', 'f1'),
        note('n3', 's1', 'Old stuff', '', 'f2'),
        note('n4', 's2', 'Lab 3', 'other subject, same title')
      ],
      events: [{ id: 'e1', subjectId: 's2', title: 'Exam', date: '2026-12-10', time: '09:00', repeat: null }],
      attachments: [
        { id: 'a1', subjectId: 's1', kind: 'file' as const, name: 'syllabus.pdf', size: 10, added: 3 },
        { id: 'a2', subjectId: 's1', kind: 'link' as const, name: 'Site', url: 'https://x.test', added: 4 }
      ]
    });
  };

  it('lays subjects out as folders', () => {
    const d = sample();
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    expect([...files.keys()].sort()).toEqual([
      'Chemistry/attachments.json', 'Chemistry/folders.json', 'Chemistry/notes/Exams/Midterm_ prep_.md', 'Chemistry/notes/Exams/Old/Old stuff.md',
      'Chemistry/notes/Empty/', 'Chemistry/notes/Lab 3.md', 'Chemistry/subject.json', 'Chemistry/tasks.json',
      'History/dates.json', 'History/notes/Lab 3.md', 'History/subject.json', 'History/tasks.json', 'vega.json'
    ].sort());
    expect(files.get('Chemistry/notes/Lab 3.md')).toBe('---\nid: "n1"\ntitle: "Lab 3"\nupdated: 5\n---\n# Lab\n---\nsome text\n');
    expect(JSON.parse(files.get('Chemistry/tasks.json')!)[0].subjectId).toBeUndefined();
  });

  it('keeps a note\'s ink at the end of its file, out of the text', () => {
    const ink = '{"v":1,"groups":[],"marks":[{"kind":"ul","color":"text","from":0,"to":2,"text":"hi"}]}';
    const d = data({ subjects: [subject('s', 'Math')], notes: [{ ...note('n1', 's', 'Ink', 'hi there\n'), ink }, note('n2', 's', 'Plain', 'x')] });
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    expect(files.get('Math/notes/Ink.md')).toContain('<!-- vega-ink');
    expect(files.get('Math/notes/Plain.md')).not.toContain('vega-ink');
    const back = fromTree(files);
    expect(back.data.notes.find((n) => n.id === 'n1')).toMatchObject({ body: 'hi there\n', ink });
    expect(back.data.notes.find((n) => n.id === 'n2')?.ink).toBeUndefined();
    expect(back.adopted).toBe(false);
    expect(sameTree(toTree(back.data, back.dirs), files)).toBe(true);
  });
  it('drops a header that was copied into a note\'s text, and a byte-order mark', () => {
    const d = data({ subjects: [subject('s', 'Math')], notes: [note('n1', 's', 'A', 'hello\n')] });
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    const path = 'Math/notes/A.md';
    const clean = files.get(path)!;
    const header = clean.slice(0, clean.indexOf('hello'));
    const squashed = '## id: "x-1" title: "A" updated: 5\n\n---\n\n';
    for (const bad of ['\uFEFF' + clean, header + header + 'hello\n', header + '---\n' + squashed + 'hello\n', header + squashed + 'hello\n']) {
      const back = fromTree(new Map(files).set(path, bad));
      expect(back.data.notes[0]).toMatchObject({ id: 'n1', title: 'A', body: 'hello\n' });
      expect(back.adopted).toBe(true);
    }
  });
  it('round-trips the data, and writing it again changes nothing', () => {
    const d = sample();
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    const back = fromTree(files);
    expect(back.adopted).toBe(false);
    expect(back.data.subjects.map((s) => s.name)).toEqual(['Chemistry', 'History']);
    expect(back.data.tasks.map((t) => [t.id, t.subjectId])).toEqual([['t1', 's1'], ['t2', 's2']]);
    expect(back.data.events).toEqual(d.events);
    expect(back.data.attachments).toEqual(d.attachments);
    const n1 = back.data.notes.find((n) => n.id === 'n1')!;
    expect(n1).toMatchObject({ title: 'Lab 3', body: '# Lab\n---\nsome text\n', subjectId: 's1', folderId: null });
    expect(back.data.notes.find((n) => n.id === 'n2')!.title).toBe('Midterm: prep?');
    const names = (id: string | null): string[] => { const f = back.data.folders.find((x) => x.id === id); return f ? [...names(f.parentId), f.name] : []; };
    expect(names(back.data.notes.find((n) => n.id === 'n3')!.folderId)).toEqual(['Exams', 'Old']);
    expect(back.data.folders.map((f) => f.name).sort()).toEqual(['Empty', 'Exams', 'Old']);
    // the ids come back as they were written, and the layout they produce is the same
    expect(back.data.folders.map((f) => f.id).sort()).toEqual(['f1', 'f2', 'f3']);
    expect(sameTree(toTree(back.data, back.dirs), files)).toBe(true);
  });

  it('keeps a folder\'s id when it is renamed or moved', () => {
    const d = sample();
    const renamed = { ...d, folders: d.folders.map((f) => (f.id === 'f1' ? { ...f, name: 'Finals' } : f.id === 'f3' ? { ...f, parentId: 'f2' } : f)) };
    const back = fromTree(toTree(renamed, assignDirs(renamed.subjects, new Map())));
    expect(back.adopted).toBe(false);
    expect(back.data.folders.find((f) => f.id === 'f1')!.name).toBe('Finals');
    expect(back.data.folders.find((f) => f.id === 'f3')).toMatchObject({ name: 'Empty', parentId: 'f2' });
    expect(back.data.notes.find((n) => n.id === 'n3')!.folderId).toBe('f2');
  });

  it('gives folders made elsewhere an id, and a copied folder a new one', () => {
    const d = sample();
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    files.set('Chemistry/notes/New/a.md', 'x');
    const added = fromTree(files);
    expect(added.adopted).toBe(true);
    const id = added.data.folders.find((f) => f.name === 'New')!.id;
    expect(id).toBeTruthy();
    // saved, then read again, it is the same
    const again = fromTree(toTree(added.data, added.dirs));
    expect(again.adopted).toBe(false);
    expect(again.data.folders.find((f) => f.name === 'New')!.id).toBe(id);
    // a folder copied with its folders.json would repeat an id
    const copy = toTree(d, assignDirs(d.subjects, new Map()));
    const list = JSON.parse(copy.get('Chemistry/folders.json')!);
    list.find((x: any) => x.path === 'Empty').id = 'f1';
    copy.set('Chemistry/folders.json', JSON.stringify(list));
    const fixed = fromTree(copy);
    expect(fixed.adopted).toBe(true);
    expect(new Set(fixed.data.folders.map((f) => f.id)).size).toBe(fixed.data.folders.length);
  });

  it('writes picture links relative to the note, and reads them back', () => {
    const link = '![p](images/0123456789abcdef.png)';
    const d = sample();
    d.notes.find((n) => n.id === 'n1')!.body = `top ${link}`;
    d.notes.find((n) => n.id === 'n3')!.body = `deep ${link}`;
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    expect(files.get('Chemistry/notes/Lab 3.md')).toContain('![p](../.images/0123456789abcdef.png)');
    expect(files.get('Chemistry/notes/Exams/Old/Old stuff.md')).toContain('![p](../../../.images/0123456789abcdef.png)');
    const back = fromTree(files);
    expect(back.data.notes.find((n) => n.id === 'n1')!.body).toBe(`top ${link}`);
    expect(back.data.notes.find((n) => n.id === 'n3')!.body).toBe(`deep ${link}`);
    expect(sameTree(toTree(back.data, back.dirs), files)).toBe(true);
    // a note still linking the old visible folder is read fine and flagged to be written again
    files.set('Chemistry/notes/Lab 3.md', files.get('Chemistry/notes/Lab 3.md')!.replace('.images/', 'images/'));
    const old = fromTree(files);
    expect(old.adopted).toBe(true);
    expect(old.data.notes.find((n) => n.id === 'n1')!.body).toBe(`top ${link}`);
  });

  it('numbers notes with the same title in one folder', () => {
    const d = data({ subjects: [subject('s', 'S')], notes: [note('b', 's', 'Same'), note('a', 's', 'same')] });
    expect([...toTree(d, assignDirs(d.subjects, new Map())).keys()].filter((k) => k.endsWith('.md')).sort()).toEqual(['S/notes/Same (2).md', 'S/notes/same.md']);
  });

  it('keeps the subject order from the index and appends folders it does not list', () => {
    const d = data({ subjects: [subject('b', 'Beta'), subject('a', 'Alpha')] });
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    expect(fromTree(files).data.subjects.map((s) => s.id)).toEqual(['b', 'a']);
    files.set('Zed/subject.json', JSON.stringify({ id: 'z', name: 'Zed' }));
    expect(fromTree(files).data.subjects.map((s) => s.id)).toEqual(['b', 'a', 'z']);
    files.delete('vega.json'); // a missing index is fine
    expect(fromTree(files).data.subjects.map((s) => s.id)).toEqual(['a', 'b', 'z']);
  });

  it('adopts notes written elsewhere', () => {
    const d = data({ subjects: [subject('s', 'S')] });
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    files.set('S/notes/Plain.md', 'just text\n');
    files.set('S/notes/Rule.md', '---\nnot a header\n---\nbody');
    files.set('S/notes/Sub/Deep.md', 'x');
    const back = fromTree(files);
    expect(back.adopted).toBe(true);
    const plain = back.data.notes.find((n) => n.title === 'Plain')!;
    expect(plain.body).toBe('just text\n');
    expect(plain.id).toBeTruthy();
    expect(back.data.notes.find((n) => n.title === 'Rule')!.body).toBe('---\nnot a header\n---\nbody');
    expect(back.data.notes.find((n) => n.title === 'Deep')!.folderId).toBeTruthy();
    expect(back.data.folders.map((f) => f.name)).toEqual(['Sub']);
  });

  it('gives a copied note a new id', () => {
    const d = data({ subjects: [subject('s', 'S')], notes: [note('n', 's', 'A')] });
    const files = toTree(d, assignDirs(d.subjects, new Map()));
    files.set('S/notes/A copy.md', files.get('S/notes/A.md')!);
    const back = fromTree(files);
    expect(back.adopted).toBe(true);
    expect(new Set(back.data.notes.map((n) => n.id)).size).toBe(2);
  });

  it('refuses damaged or duplicated subjects rather than guessing', () => {
    expect(() => fromTree(new Map([['A/subject.json', '{nope']]))).toThrow(/A\/subject.json/);
    expect(() => fromTree(new Map([['A/subject.json', '{"id":"x"}'], ['B/subject.json', '{"id":"x"}']]))).toThrow(/same subject/);
    expect(() => fromTree(new Map([['A/subject.json', '{"id":"x"}'], ['A/tasks.json', '{']]))).toThrow(/A\/tasks.json/);
    expect(() => fromTree(new Map([['A/subject.json', '{"id":"x"}'], ['A/tasks.json', '{}']]))).toThrow(/list/);
  });

  it('puts subjects of an empty workspace', () => {
    expect(fromTree(new Map()).data.subjects).toEqual([]);
  });
});

describe('changes', () => {
  it('works out what to write and delete', () => {
    const prev: Files = new Map([['a', '1'], ['b', '2'], ['c', '3']]);
    const next: Files = new Map([['a', '1'], ['b', 'two'], ['d', '4']]);
    expect(diffTree(prev, next)).toEqual({ writes: [['b', 'two'], ['d', '4']], deletes: ['c'] });
    expect(sameTree(prev, new Map(prev))).toBe(true);
    expect(sameTree(prev, next)).toBe(false);
  });
  it('follows a renamed folder', () => {
    const files: Files = new Map([['Math/tasks.json', '[]'], ['Math/notes/a.md', 'x'], ['Mathematics/x.json', '']]);
    expect([...applyRenames(files, [['Math', 'Algebra']]).keys()]).toEqual(['Algebra/tasks.json', 'Algebra/notes/a.md', 'Mathematics/x.json']);
  });
  it('only owns the files it writes', () => {
    for (const p of ['vega.json', 'A/subject.json', 'A/tasks.json', 'A/dates.json', 'A/attachments.json', 'A/notes/x.md', 'A/notes/F/', 'A/notes/F/x.md']) expect(owned(p), p).toBe(true);
    for (const p of ['A/other.json', 'A/notes/readme.txt', 'A/files/x.md', 'A/sub/tasks.json', 'x.md']) expect(owned(p), p).toBe(false);
  });
});

describe('attached file names', () => {
  it('are made unique within a subject', () => {
    const f = (id: string, subjectId: string, name: string) => ({ id, subjectId, kind: 'file' as const, name, size: 1, added: 1 });
    const d = data({ attachments: [f('1', 'a', 'x.pdf'), f('2', 'a', 'X.pdf'), f('3', 'b', 'x.pdf'), f('4', 'a', 'notes'), f('5', 'a', 'notes')] });
    uniqueAttachmentNames(d);
    expect(d.attachments.map((a) => a.name)).toEqual(['x.pdf', 'X (2).pdf', 'x.pdf', 'notes', 'notes (2)']);
  });
});

describe('notes from a build that kept tags', () => {
  it('ignore the tags line and write the file again without it', () => {
    const files = new Map([
      ['vega.json', JSON.stringify({ version: 7, subjects: [{ id: 's', dir: 'S' }] })],
      ['S/subject.json', JSON.stringify({ id: 's', name: 'S', color: '#8ab4ff', created: 1 })],
      ['S/notes/A.md', '---\nid: "n"\ntitle: "A"\nupdated: 5\ntags: ["x"]\n---\nstudy\n']
    ]);
    const r = fromTree(files);
    expect(r.data.notes[0].body).toBe('study\n');
    expect(r.adopted).toBe(true);
  });
});
