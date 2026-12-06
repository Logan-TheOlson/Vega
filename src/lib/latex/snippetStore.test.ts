import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeSnippets } from './snippets';

const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, v),
  removeItem: (k: string) => void storage.delete(k)
});

const { snippetStore, loadSnippets } = await import('./snippetStore.svelte');
const { DEFAULT_SNIPPETS } = await import('./defaultSnippets');

beforeEach(() => { snippetStore.reset(); storage.clear(); });

describe('normalizeSnippets', () => {
  const ok = { id: 'a', trigger: 'qq', replacement: '\\quad', mode: 'math', auto: true, word: false, regex: false, visual: false, enabled: true };
  it('keeps good snippets and drops broken ones', () => {
    expect(normalizeSnippets([ok, null, 5, { trigger: '', replacement: 'x' }, { trigger: 'a' }])).toEqual([ok]);
  });
  it('fills in missing fields', () => {
    const [s] = normalizeSnippets([{ trigger: 'a', replacement: 'b' }])!;
    expect(s).toMatchObject({ mode: 'math', auto: true, word: false, regex: false, visual: false, enabled: true });
    expect(s.id).toBeTruthy();
  });
  it('repairs an unknown mode and duplicate ids', () => {
    const r = normalizeSnippets([{ ...ok, mode: 'bogus' }, { ...ok, trigger: 'b' }])!;
    expect(r[0].mode).toBe('math');
    expect(new Set(r.map((x) => x.id)).size).toBe(2);
  });
  it('returns null when nothing is usable', () => {
    expect(normalizeSnippets('x')).toBeNull();
    expect(normalizeSnippets([])).toBeNull();
    expect(normalizeSnippets([{ nope: 1 }])).toBeNull();
  });
});

describe('snippet store', () => {
  it('starts with the default set', () => {
    expect(snippetStore.snippets).toHaveLength(DEFAULT_SNIPPETS.length);
    expect(snippetStore.compiled.length).toBeGreaterThan(150);
  });
  it('adds a snippet at the top, remembers it, and applies it at once', () => {
    const s = snippetStore.add();
    s.trigger = 'qq';
    s.replacement = '\\quad $0';
    snippetStore.touch();
    expect(snippetStore.snippets[0].trigger).toBe('qq');
    expect(snippetStore.compiled.some((c) => c.snippet.trigger === 'qq')).toBe(true);
    expect(JSON.parse(storage.get('vega.snippets.v3')!)[0].trigger).toBe('qq');
  });
  it('a snippet that is not filled in yet does nothing', () => {
    const before = snippetStore.compiled.length;
    snippetStore.add();
    expect(snippetStore.compiled).toHaveLength(before); // empty trigger is skipped
  });
  it('switching a snippet off takes it out of use', () => {
    const sq = snippetStore.snippets.find((s) => s.trigger === 'sq')!;
    sq.enabled = false;
    snippetStore.touch();
    expect(snippetStore.compiled.some((c) => c.snippet.trigger === 'sq')).toBe(false);
  });
  it('removes and resets', () => {
    snippetStore.remove(snippetStore.snippets[0].id);
    expect(snippetStore.snippets).toHaveLength(DEFAULT_SNIPPETS.length - 1);
    snippetStore.reset();
    expect(snippetStore.snippets).toHaveLength(DEFAULT_SNIPPETS.length);
  });
  it('new snippets get ids that do not clash', () => {
    const a = snippetStore.add();
    const b = snippetStore.add();
    expect(a.id).not.toBe(b.id);
  });
});

describe('moving from the first default set', () => {
  it('keeps the snippets the user wrote and uses the new defaults', async () => {
    storage.set('vega.snippets.v2', JSON.stringify([
      { id: 'd1', trigger: 'old default', replacement: 'x', mode: 'math', auto: true, word: false, regex: false, visual: false, enabled: true },
      { id: 'u1', trigger: 'mine', replacement: '\\mine', mode: 'math', auto: true, word: false, regex: false, visual: false, enabled: true }
    ]));
    vi.resetModules();
    const fresh = (await import('./snippetStore.svelte')).snippetStore;
    expect(fresh.snippets[0].trigger).toBe('mine');
    expect(fresh.snippets.some((s) => s.trigger === 'old default')).toBe(false);
    expect(fresh.snippets.length).toBe(DEFAULT_SNIPPETS.length + 1);
  });
});

describe('the tag snippet', () => {
  it('is a built-in that puts the cursor inside \\tag{}', () => {
    const tag = DEFAULT_SNIPPETS.find((s) => s.trigger === 'tag')!;
    expect(tag).toMatchObject({ replacement: '\\tag{$0}', mode: 'math', auto: true });
    expect(snippetStore.compiled.some((c) => c.snippet.trigger === 'tag')).toBe(true);
  });
  it('reaches people who already saved their snippets, once, without bringing back deleted ones', () => {
    // a list saved before new built-ins were tracked: no "seen" count, no tag, and one built-in deleted
    const saved = DEFAULT_SNIPPETS.filter((s) => s.trigger !== 'tag' && s.trigger !== 'sq');
    storage.set('vega.snippets.v3', JSON.stringify(saved));
    const first = loadSnippets();
    expect(first.upgraded).toBe(true);
    expect(first.list.some((s) => s.trigger === 'tag')).toBe(true);
    expect(first.list.some((s) => s.trigger === 'sq')).toBe(false); // deleted stays deleted
    // once saved again it is not added a second time
    storage.set('vega.snippets.v3', JSON.stringify(first.list));
    storage.set('vega.snippets.seen', String(DEFAULT_SNIPPETS.length));
    const second = loadSnippets();
    expect(second.upgraded).toBe(false);
    expect(second.list.filter((s) => s.trigger === 'tag')).toHaveLength(1);
    // and a user who deleted tag afterwards keeps it deleted
    storage.set('vega.snippets.v3', JSON.stringify(first.list.filter((s) => s.trigger !== 'tag')));
    expect(loadSnippets().list.some((s) => s.trigger === 'tag')).toBe(false);
  });
});
