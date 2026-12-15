import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain script, no types
import { entryFor } from './release-notes.mjs';

const md = '# What\'s new\n\n## 0.2.1\n\n- One\n- Two\n\n## 0.2.0\n\n- Old\n';
describe('a release\'s notes', () => {
  it('are the lines under its heading, up to the next version', () => {
    expect(entryFor(md, '0.2.1')).toBe('- One\n- Two');
    expect(entryFor(md, '0.2.0')).toBe('- Old');
  });
  it('are empty for a version that is not written, and do not match part of one', () => {
    expect(entryFor(md, '0.3.0')).toBe('');
    expect(entryFor(md, '0.2')).toBe('');
  });
});
