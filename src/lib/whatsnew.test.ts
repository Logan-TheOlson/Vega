import { describe, expect, it } from 'vitest';
import { bullets, compare, entriesBetween, parseChangelog } from './whatsnew';

const md = `# What's new

Some words.

## 0.2.1

- One
- Two

## v0.2.0 - December

* Old one

## 0.1.9

Nothing listed.
`;

describe('release notes', () => {
  it('reads each version and its lines, leaving out what has none', () => {
    expect(parseChangelog(md)).toEqual([{ version: '0.2.1', items: ['One', 'Two'] }, { version: '0.2.0', items: ['Old one'] }]);
  });
  it('reads the lines of a release body', () => {
    expect(bullets('Intro\n- a\n  * b\nnot this')).toEqual(['a', 'b']);
  });
  it('compares versions by number, not by text', () => {
    expect(compare('0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compare('1.0.0', '1.0.0')).toBe(0);
    expect(compare('0.2.0', '0.2.1')).toBeLessThan(0);
  });
  it('picks what came after the version you had, up to the one you have, newest first', () => {
    const all = [...parseChangelog(md), { version: '0.3.0', items: ['Later'] }, { version: '0.1.0', items: ['First'] }];
    expect(entriesBetween(all, '0.1.0', '0.2.1').map((e) => e.version)).toEqual(['0.2.1', '0.2.0']);
    expect(entriesBetween(all, null, '0.2.0').map((e) => e.version)).toEqual(['0.2.0', '0.1.0']);
    expect(entriesBetween(all, '0.2.1', '0.2.1')).toEqual([]);
  });
});
