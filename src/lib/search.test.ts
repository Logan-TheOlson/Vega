import { describe, expect, it } from 'vitest';
import { fold, plainText, searchAll, snippet, type Searchable } from './search';

const data: Searchable = {
  subjects: [{ id: 's1', name: 'Physics', color: '#fff', created: 0 }, { id: 's2', name: 'Calculus', color: '#fff', created: 0 }],
  tasks: [
    { id: 't1', title: 'Problem set 7', due: '2026-11-24', done: false, created: 2, subjectId: 's2', description: 'integration by parts', repeat: null },
    { id: 't2', title: 'Lab report', due: null, done: true, created: 1, subjectId: 's1', description: '', repeat: null },
    { id: 't3', title: 'Physics reading', due: null, done: false, created: 3, subjectId: null, description: '', repeat: null }
  ],
  notes: [
    { id: 'n1', title: 'Lorentz force', body: '### <span style="color:red">Topics</span>\n- Magnetic force on a charge\n- Biot-Savart law', updated: 1, subjectId: 's1', folderId: null, tags: [] },
    { id: 'n2', title: '', body: 'Remember the Fermí level', updated: 2, subjectId: null, folderId: null, tags: [] }
  ],
  events: [{ id: 'e1', subjectId: 's1', title: 'Midterm exam', date: '2026-12-01', time: '09:30', repeat: null }],
  attachments: [
    { id: 'a1', subjectId: 's1', kind: 'file', name: 'syllabus.pdf', size: 10, added: 0 },
    { id: 'a2', subjectId: 's2', kind: 'link', name: 'Course page', url: 'https://example.edu/calc', added: 0 }
  ]
};

describe('fold', () => {
  it('ignores case and accents', () => expect(fold('Fermí LEVEL')).toBe('fermi level'));
});

describe('plainText', () => {
  it('drops formatting marks, tags, links and images', () => {
    expect(plainText('### <span style="color:red">Topics</span>\n- **bold** [site](http://x.y) ![pic](data:image/png;base64,AAA)')).toBe('Topics bold site');
  });
});

describe('snippet', () => {
  it('returns short text as is and centres long text on the match', () => {
    expect(snippet('short text', ['short'])).toBe('short text');
    const long = `${'a '.repeat(60)}needle ${'b '.repeat(60)}`;
    const s = snippet(long, ['needle']);
    expect(s).toContain('needle');
    expect(s.startsWith('…') && s.endsWith('…')).toBe(true);
    expect(s.length).toBeLessThan(110);
  });
});

describe('searchAll', () => {
  it('returns nothing for an empty query', () => {
    expect(searchAll(data, '')).toEqual([]);
    expect(searchAll(data, '   ')).toEqual([]);
  });
  it('finds every kind of item', () => {
    const kinds = (q: string) => searchAll(data, q).map((h) => h.kind);
    expect(kinds('problem')).toContain('task');
    expect(kinds('lorentz')).toContain('note');
    expect(kinds('midterm')).toContain('date');
    expect(kinds('syllabus')).toContain('file');
    expect(kinds('course')).toContain('link');
    expect(kinds('calculus')).toContain('subject');
  });
  it('requires every word, in any order', () => {
    expect(searchAll(data, 'set problem').map((h) => h.id)).toContain('t1');
    expect(searchAll(data, 'problem zebra')).toEqual([]);
  });
  it('searches note bodies without matching formatting', () => {
    expect(searchAll(data, 'biot').map((h) => h.id)).toEqual(['n1']);
    expect(searchAll(data, 'span')).toEqual([]);
    expect(searchAll(data, 'color')).toEqual([]);
  });
  it('matches accents and case-insensitively', () => {
    expect(searchAll(data, 'fermi').map((h) => h.id)).toEqual(['n2']);
    expect(searchAll(data, 'FERMÍ')[0].title).toBe('Untitled');
  });
  it('finds items by their subject name', () => {
    const ids = searchAll(data, 'physics').map((h) => h.id);
    expect(ids).toEqual(expect.arrayContaining(['s1', 't2', 't3', 'n1', 'e1', 'a1']));
  });
  it('ranks title matches above body matches and open above done tasks', () => {
    const ids = searchAll(data, 'physics').map((h) => h.id);
    expect(ids[0]).toBe('s1');
    expect(ids.indexOf('t3')).toBeLessThan(ids.indexOf('t2'));
  });
  it('respects the limit', () => {
    expect(searchAll(data, 'e', 3)).toHaveLength(3);
  });
});

describe('searching by tag', () => {
  const tagged: Searchable = {
    ...data,
    notes: [
      { id: 'a', title: 'Old', body: 'review the final', updated: 1, subjectId: 's1', folderId: null, tags: ['exam/final', 'chem'] },
      { id: 'b', title: 'New', body: 'plan', updated: 5, subjectId: 's2', folderId: null, tags: ['Exam'] },
      { id: 'c', title: 'Other', body: 'no tags # here, item #1', updated: 9, subjectId: 's1', folderId: null, tags: [] }
    ]
  };
  it('lists the notes with a tag, newest first, from #tag or tag:', () => {
    expect(searchAll(tagged, '#exam').map((h) => h.id)).toEqual(['b', 'a']);
    expect(searchAll(tagged, 'tag:EXAM').map((h) => h.id)).toEqual(['b', 'a']);
    expect(searchAll(tagged, '#exam/final').map((h) => h.id)).toEqual(['a']);
  });
  it('needs every tag, and any other words narrow it further', () => {
    expect(searchAll(tagged, '#exam #chem').map((h) => h.id)).toEqual(['a']);
    expect(searchAll(tagged, '#exam plan').map((h) => h.id)).toEqual(['b']);
    expect(searchAll(tagged, '#nothing')).toEqual([]);
  });
  it('shows the tags a note has', () => {
    expect(searchAll(tagged, '#chem')[0].detail).toContain('#exam/final #chem');
  });
});
