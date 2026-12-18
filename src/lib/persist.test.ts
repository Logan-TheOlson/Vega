import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEYS, load, loadJson, remove, save, saveJson } from './persist';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

describe('persist', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('saves, loads and removes text and JSON', () => {
    vi.stubGlobal('localStorage', memory());
    expect(load('a')).toBeNull();
    expect(save('a', 'x') && load('a')).toBe('x');
    saveJson('j', { n: 1 });
    expect(loadJson('j', null)).toEqual({ n: 1 });
    remove('a');
    expect(load('a')).toBeNull();
  });

  it('gives the fallback for missing or unreadable JSON', () => {
    vi.stubGlobal('localStorage', memory());
    expect(loadJson('none', [1])).toEqual([1]);
    save('bad', '{oops');
    expect(loadJson('bad', 'f')).toBe('f');
  });

  it('never throws when there is no store or it is full', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('no'); } });
    expect(load('a')).toBeNull();
    expect(save('a', 'x')).toBe(false);
    expect(() => remove('a')).not.toThrow();
    expect(loadJson('a', 7)).toBe(7);
  });

  it('keeps every name unique', () => {
    const all = Object.values(KEYS).flat();
    expect(new Set(all).size).toBe(all.length);
  });
});
