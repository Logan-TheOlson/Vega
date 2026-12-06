import { describe, expect, it } from 'vitest';
import { TagIndex } from './tagindex';

const n = (id: string, body: string) => ({ id, body });

describe('TagIndex', () => {
  it('counts notes per tag, most used first, ignoring case', () => {
    const ix = new TagIndex();
    expect(ix.counts([n('1', '#a #b'), n('2', '#a'), n('3', '#A #c')])).toEqual([{ tag: 'a', count: 3 }, { tag: 'b', count: 1 }, { tag: 'c', count: 1 }]);
  });
  it('follows edits, removals and additions', () => {
    const ix = new TagIndex();
    ix.counts([n('1', '#a'), n('2', '#a #b')]);
    expect(ix.counts([n('1', '#b'), n('2', '#a #b'), n('3', '#z')]).map((c) => [c.tag, c.count])).toEqual([['b', 2], ['a', 1], ['z', 1]]);
    expect(ix.counts([n('2', '#a #b')]).map((c) => [c.tag, c.count])).toEqual([['a', 1], ['b', 1]]); // notes 1 and 3 are gone
    expect(ix.counts([])).toEqual([]);
  });
  it('works a note out again only when its text changed', () => {
    const ix = new TagIndex();
    const first = ix.tagsOf(n('1', 'x #a'));
    expect(ix.tagsOf(n('1', 'x #a'))).toBe(first); // same text: the very same result
    expect(ix.tagsOf(n('1', 'x #b'))).toEqual(['b']);
  });
  it('gives the same list until something changes', () => {
    const ix = new TagIndex();
    const notes = [n('1', '#a')];
    const list = ix.counts(notes);
    expect(ix.counts(notes)).toBe(list);
    expect(ix.counts([n('1', '#a #b')])).not.toBe(list);
  });
});
