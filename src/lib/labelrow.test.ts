import { describe, expect, it } from 'vitest';
import { labelRow } from './labelrow';

const d = (key: string, x: number, rank = 1) => ({ key, x, rank });

describe('labelRow', () => {
  it('gives each name the room up to the next one', () => {
    const r = labelRow([d('a', 0), d('b', 300), d('c', 600)], 900);
    expect(r.map((p) => [p.item.key, p.left, p.w])).toEqual([['a', 0, 170], ['b', 300, 170], ['c', 600, 170]]);
  });
  it('counts a crowded date on the nearest name', () => {
    const r = labelRow([d('a', 100), d('b', 130), d('c', 400)], 900);
    expect(r.map((p) => p.item.key)).toEqual(['a', 'c']);
    expect(r[0].more.map((m) => m.key)).toEqual(['b']);
  });
  it('keeps the name of what matters when two crowd', () => {
    const r = labelRow([d('past', 100, 3), d('next', 130, 0)], 900);
    expect(r.map((p) => p.item.key)).toEqual(['next']);
    expect(r[0].more.map((m) => m.key)).toEqual(['past']);
  });
  it('keeps a name inside the width', () => {
    const r = labelRow([d('a', 880)], 900);
    expect(r[0].left).toBe(790);
    expect(r[0].w).toBe(110);
  });
});
