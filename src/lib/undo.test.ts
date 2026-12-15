import { describe, expect, it } from 'vitest';
import { take } from './undo.svelte';

type Item = { id: string; done?: boolean };
const ids = (l: Item[]) => l.map((x) => x.id);
const make = (...s: string[]): Item[] => s.map((id) => ({ id }));

describe('take', () => {
  it('removes the matching items in place and returns them', () => {
    const list = make('a', 'b', 'c', 'd');
    const r = take(() => list, (x) => x.id === 'b' || x.id === 'd');
    expect(ids(list)).toEqual(['a', 'c']);
    expect(ids(r.items)).toEqual(['b', 'd']);
  });

  it('restores every item to its old position', () => {
    const list = make('a', 'b', 'c', 'd', 'e');
    const r = take(() => list, (x) => x.id === 'b' || x.id === 'e');
    r.restore();
    expect(ids(list)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('removes nothing when nothing matches, and restoring then changes nothing', () => {
    const list = make('a', 'b');
    const r = take(() => list, () => false);
    expect(r.items).toEqual([]);
    r.restore();
    expect(ids(list)).toEqual(['a', 'b']);
  });

  it('puts back what the item was when it was removed, not what it became', () => {
    const list: Item[] = [{ id: 'a', done: false }];
    const held = list[0];
    const r = take(() => list, () => true);
    held.done = true; // an open editor still holds the removed object
    r.restore();
    expect(list[0].done).toBe(false);
  });

  it('clamps to the end when the list has shrunk meanwhile', () => {
    const list = make('a', 'b', 'c');
    const r = take(() => list, (x) => x.id === 'c');
    list.length = 0;
    r.restore();
    expect(ids(list)).toEqual(['c']);
  });

  it('restores into the list as it is now, even if the owner swapped the array', () => {
    let list = make('a', 'b', 'c');
    const r = take(() => list, (x) => x.id === 'b');
    list = [...list]; // the owner reassigns its field (a reorder, a reload)
    r.restore();
    expect(ids(list)).toEqual(['a', 'b', 'c']);
  });

  it('undoes removals last-in-first-out', () => {
    const list = make('a', 'b', 'c', 'd');
    const first = take(() => list, (x) => x.id === 'b');
    const second = take(() => list, (x) => x.id === 'a');
    second.restore();
    first.restore();
    expect(ids(list)).toEqual(['a', 'b', 'c', 'd']);
  });
});
