import { describe, expect, it } from 'vitest';
import { buildRows, canMoveFolder, descendantIds, folderContents, folderPath, moveFolder, moveNote, normalizeFolders, rootKey } from './folders';
import type { Folder, Note, Subject } from './model';

const subj = (id: string, name = id): Subject => ({ id, name, color: '#fff', created: 0 });
const folder = (id: string, parentId: string | null, subjectId: string | null, name = id): Folder => ({ id, name, parentId, subjectId, created: 0 });
const note = (id: string, subjectId: string | null, folderId: string | null, updated = 0, title = id): Note => ({ id, title, body: '', updated, subjectId, folderId, tags: [] });

describe('descendants and paths', () => {
  const fs = [folder('a', null, 's'), folder('b', 'a', 's'), folder('c', 'b', 's'), folder('x', null, 's')];
  it('finds everything inside a folder', () => {
    expect([...descendantIds(fs, 'a')].sort()).toEqual(['b', 'c']);
    expect([...descendantIds(fs, 'x')]).toEqual([]);
  });
  it('gives the path from the top', () => {
    expect(folderPath(fs, 'c').map((f) => f.id)).toEqual(['a', 'b', 'c']);
    expect(folderPath(fs, null)).toEqual([]);
  });
  it('does not allow a folder to move into itself or what it holds', () => {
    expect(canMoveFolder(fs, 'a', { kind: 'folder', id: 'a' })).toBe(false);
    expect(canMoveFolder(fs, 'a', { kind: 'folder', id: 'c' })).toBe(false);
    expect(canMoveFolder(fs, 'c', { kind: 'folder', id: 'x' })).toBe(true);
    expect(canMoveFolder(fs, 'a', { kind: 'root', subjectId: null })).toBe(true);
  });
});

describe('moving a note', () => {
  const fs = [folder('a', null, 's1')];
  it('into a folder takes the folder\'s subject', () => {
    const n = note('n', null, null);
    expect(moveNote(n, fs, { kind: 'folder', id: 'a' })).toBe(true);
    expect(n).toMatchObject({ folderId: 'a', subjectId: 's1' });
  });
  it('to the top of a subject leaves its folder', () => {
    const n = note('n', 's1', 'a');
    expect(moveNote(n, fs, { kind: 'root', subjectId: 's2' })).toBe(true);
    expect(n).toMatchObject({ folderId: null, subjectId: 's2' });
  });
  it('does nothing when it is already there, or the folder is gone', () => {
    expect(moveNote(note('n', 's1', 'a'), fs, { kind: 'folder', id: 'a' })).toBe(false);
    expect(moveNote(note('n', null, null), fs, { kind: 'folder', id: 'missing' })).toBe(false);
  });
});

describe('moving a folder', () => {
  it('takes its subfolders and notes along, changing their subject', () => {
    const fs = [folder('a', null, 's1'), folder('b', 'a', 's1'), folder('t', null, 's2')];
    const ns = [note('n1', 's1', 'a'), note('n2', 's1', 'b'), note('n3', 's1', null)];
    expect(moveFolder(fs[0], fs, ns, { kind: 'folder', id: 't' })).toBe(true);
    expect(fs.map((f) => [f.id, f.parentId, f.subjectId])).toEqual([['a', 't', 's2'], ['b', 'a', 's2'], ['t', null, 's2']]);
    expect(ns.map((n) => n.subjectId)).toEqual(['s2', 's2', 's1']);
  });
  it('refuses to move into itself', () => {
    const fs = [folder('a', null, 's'), folder('b', 'a', 's')];
    expect(moveFolder(fs[0], fs, [], { kind: 'folder', id: 'b' })).toBe(false);
    expect(fs[0].parentId).toBeNull();
  });
  it('can move to the top of a subject or to Unfiled', () => {
    const fs = [folder('a', null, 's1'), folder('b', 'a', 's1')];
    expect(moveFolder(fs[1], fs, [], { kind: 'root', subjectId: null })).toBe(true);
    expect(fs[1]).toMatchObject({ parentId: null, subjectId: null });
  });
});

describe('folderContents', () => {
  it('lists the folder, its subfolders and every note inside', () => {
    const fs = [folder('a', null, 's'), folder('b', 'a', 's'), folder('z', null, 's')];
    const ns = [note('n1', 's', 'a'), note('n2', 's', 'b'), note('n3', 's', 'z'), note('n4', 's', null)];
    const c = folderContents(fs, ns, 'a');
    expect(c.folders.map((f) => f.id)).toEqual(['a', 'b']);
    expect(c.notes.map((n) => n.id)).toEqual(['n1', 'n2']);
  });
});

describe('normalizeFolders', () => {
  const known = new Set(['s1', 's2']);
  it('drops missing parents and loops', () => {
    const r = normalizeFolders([folder('a', 'ghost', 's1'), folder('b', 'c', 's1'), folder('c', 'b', 's1'), folder('d', 'd', 's1')], [], known);
    expect(r.folders.find((f) => f.id === 'a')!.parentId).toBeNull();
    expect(r.folders.find((f) => f.id === 'd')!.parentId).toBeNull();
    const [b, c] = ['b', 'c'].map((id) => r.folders.find((f) => f.id === id)!);
    expect(b.parentId === null || c.parentId === null).toBe(true);
  });
  it('gives a folder the subject of its top folder, and a note that of its folder', () => {
    const r = normalizeFolders([folder('a', null, 's1'), folder('b', 'a', 's2')], [note('n', 's2', 'b')], known);
    expect(r.folders.find((f) => f.id === 'b')!.subjectId).toBe('s1');
    expect(r.notes[0]).toMatchObject({ folderId: 'b', subjectId: 's1' });
  });
  it('forgets unknown subjects and folders that no longer exist', () => {
    const r = normalizeFolders([folder('a', null, 'gone')], [note('n', 's1', 'missing')], known);
    expect(r.folders[0].subjectId).toBeNull();
    expect(r.notes[0].folderId).toBeNull();
  });
});

describe('buildRows', () => {
  const subjects = [subj('s1', 'Physics'), subj('s2', 'Art')];
  const fs = [folder('b', null, 's1', 'Beta'), folder('a', null, 's1', 'alpha'), folder('c', 'a', 's1', 'Child')];
  const ns = [note('n1', 's1', null, 5, 'Top'), note('n2', 's1', 'a', 9, 'Inside'), note('n3', null, null, 1, 'Loose')];

  it('shows every subject and Unfiled as roots', () => {
    const rows = buildRows(subjects, fs, ns, new Set());
    expect(rows.map((r) => [r.kind, r.name, r.depth])).toEqual([['root', 'Physics', 0], ['root', 'Art', 0], ['root', 'Unfiled', 0]]);
    expect(rows[0]).toMatchObject({ hasChildren: true, expanded: false, count: 2 });
    expect(rows[1].hasChildren).toBe(false);
  });
  it('lists folders A–Z then notes newest first, inside expanded ones only', () => {
    const rows = buildRows(subjects, fs, ns, new Set([rootKey('s1'), 'a']));
    expect(rows.slice(0, 7).map((r) => `${' '.repeat(r.depth)}${r.name}`)).toEqual([
      'Physics', ' alpha', '  Child', '  Inside', ' Beta', ' Top', 'Art'
    ]);
  });
  it('counts the notes inside a folder, subfolders included', () => {
    const rows = buildRows(subjects, fs, ns, new Set([rootKey('s1')]));
    expect(rows.find((r) => r.id === 'a')!.count).toBe(1);
  });
  it('with a scope, shows just that subject without its own row', () => {
    const rows = buildRows(subjects, fs, ns, new Set(['a']), 's1');
    expect(rows.map((r) => r.name)).toEqual(['alpha', 'Child', 'Inside', 'Beta', 'Top']);
    expect(rows[0].depth).toBe(0);
  });
});
