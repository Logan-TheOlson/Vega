import { describe, expect, it } from 'vitest';
import { applyDelta, parseSettings, snippetDelta, writeSettings } from './settings';
import type { Snippet } from './latex/snippets';

const sn = (id: string, trigger: string, extra: Partial<Snippet> = {}): Snippet => ({
  id, trigger, replacement: trigger + '!', mode: 'math', auto: true, word: false, regex: false, visual: false, enabled: true, ...extra
});
const BUILT = [sn('d1', 'a'), sn('d2', 'b'), sn('d3', 'c')];

describe('settings file', () => {
  it('reads sections and refuses anything else', () => {
    expect(parseSettings('{"version":1,"theme":{"id":"x"}}')).toEqual({ version: 1, theme: { id: 'x' } });
    for (const bad of ['', '  ', '[1]', 'null', '{oops', '3']) expect(parseSettings(bad)).toBeNull();
  });
  it('writes versioned, readable JSON that reads back', () => {
    const text = writeSettings({ theme: { id: 'vega' } });
    expect(text.endsWith('\n')).toBe(true);
    expect(parseSettings(text)).toEqual({ version: 1, theme: { id: 'vega' } });
  });
});

describe('snippet delta', () => {
  it('is empty for the built-ins as they are', () => {
    expect(snippetDelta(structuredClone(BUILT), BUILT)).toEqual({ added: [], changed: [], removed: [] });
  });
  it('records what was added, changed and deleted, and rebuilds the same list', () => {
    const list = [sn('u1', 'mine'), sn('d1', 'a', { replacement: 'edited' }), sn('d3', 'c', { enabled: false })];
    const d = snippetDelta(list, BUILT);
    expect(d.added.map((s) => s.id)).toEqual(['u1']);
    expect(d.changed.map((s) => s.id)).toEqual(['d1', 'd3']);
    expect(d.removed).toEqual(['d2']);
    expect(applyDelta(JSON.parse(JSON.stringify(d)), BUILT)).toEqual(list);
  });
  it('gives new built-ins to a delta saved before they existed', () => {
    const d = snippetDelta([sn('d1', 'a'), sn('d3', 'c')], BUILT); // d2 deleted
    const newer = [...BUILT, sn('a1', 'new')];
    expect(applyDelta(d, newer).map((s) => s.id)).toEqual(['d1', 'd3', 'a1']);
  });
  it('copes with junk and with a user snippet that reuses a built-in id', () => {
    expect(applyDelta(undefined, BUILT)).toEqual(BUILT);
    expect(applyDelta({ added: 5, changed: 'x', removed: [1, 'd2'] }, BUILT).map((s) => s.id)).toEqual(['d1', 'd3']);
    expect(applyDelta({ added: [sn('d1', 'dup')] }, BUILT)).toEqual(BUILT);
  });
});
