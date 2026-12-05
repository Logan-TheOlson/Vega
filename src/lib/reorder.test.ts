import { describe, expect, it } from 'vitest';
import { moveBefore } from './reorder';

const L = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
const ids = (l: { id: string }[]) => l.map((x) => x.id).join('');

describe('moveBefore', () => {
  it('moves an item earlier and later', () => {
    expect(ids(moveBefore(L, 'd', 'b'))).toBe('adbc');
    expect(ids(moveBefore(L, 'a', 'd'))).toBe('bcad');
  });
  it('moves to the end with null', () => expect(ids(moveBefore(L, 'a', null))).toBe('bcda'));
  it('leaves things alone for unknown ids or itself', () => {
    expect(moveBefore(L, 'x', 'a')).toBe(L);
    expect(moveBefore(L, 'a', 'zzz')).toBe(L);
    expect(moveBefore(L, 'b', 'b')).toBe(L);
  });
  it('does not change the original', () => { moveBefore(L, 'd', 'a'); expect(ids(L)).toBe('abcd'); });
});
