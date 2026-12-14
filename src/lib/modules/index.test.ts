import { describe, expect, it } from 'vitest';
import { newerVersion, updatesFor, knownFromIndex, type Index, type IndexEntry } from './index';
import type { Loaded } from './loader';

const entry = (o: Partial<IndexEntry>): IndexEntry => ({ id: 'figure', name: 'Figure', description: '', version: '1.1.0', apiVersion: 1, fences: ['figure'], icon: 'M1 1', url: 'u', sha256: 'h', size: 1, signature: 's', ...o });
const installed = (id: string, version: string) => ({ id, version }) as Loaded;

describe('versions', () => {
  it('compare as numbers', () => {
    expect(newerVersion('1.10.0', '1.9.0')).toBe(true);
    expect(newerVersion('1.0.1', '1.0')).toBe(true);
    expect(newerVersion('1.0.0', '1.0.0')).toBe(false);
    expect(newerVersion('0.9.9', '1.0.0')).toBe(false);
  });
});

describe('newer versions in the module list', () => {
  const index: Index = { counter: 1, modules: [entry({}), entry({ id: 'sketch', version: '2.0.0', fences: ['sketch'] }), entry({ id: 'big', version: '9.0.0', apiVersion: 2 })] };
  it('finds a newer version of what is installed, whatever API it needs (it comes with an app update)', () => {
    const list = [installed('figure', '1.0.0'), installed('sketch', '2.0.0'), installed('big', '1.0.0')];
    expect(updatesFor(index, list).map((e) => e.id)).toEqual(['figure', 'big']);
  });
  it('offers nothing for what is not installed, or without a list', () => {
    expect(updatesFor(index, [])).toEqual([]);
    expect(updatesFor(null, [installed('figure', '1.0.0')])).toEqual([]);
  });
  it('gives cards what they need to name a module', () => {
    expect(knownFromIndex(index)[0]).toEqual({ id: 'figure', name: 'Figure', fences: ['figure'], icon: 'M1 1' });
    expect(knownFromIndex(null)).toEqual([]);
  });
});
