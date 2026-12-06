import { DEFAULT_SNIPPETS, REVISIONS } from './defaultSnippets';
import { settingsSync } from '../settingsSync.svelte';
import { applyDelta, snippetDelta } from '../settings';
import { compileSnippets, newSnippetId, normalizeSnippets, type Compiled, type Snippet } from './snippets';

const KEY = 'vega.snippets.v3';
/** Earlier saved copies held an older default set, which is not reused; only the user's own snippets carry over. */
const OLD_KEYS = ['vega.snippets.v2', 'vega.snippets.v1'];

/** The ids of the built-ins a saved list has already been offered, so ones the user deleted stay deleted. */
const SEEN_KEY = 'vega.snippets.seenIds';
/** The keys of the revisions (changed built-in texts) already applied to the saved list. */
const REVISED_KEY = 'vega.snippets.revised';
/** Before ids were tracked, a saved list had been offered every built-in that is numbered by position. */
const LEGACY_IDS = DEFAULT_SNIPPETS.filter((s) => /^d\d+$/.test(s.id)).map((s) => s.id);

const defaults = (): Snippet[] => structuredClone(DEFAULT_SNIPPETS);
const readList = (key: string): string[] | null => {
  try { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : null; } catch { return null; }
};

/**
 * The saved snippets, or the defaults. Built-ins added in a later version are appended to a saved list once (ones the
 * user deleted stay deleted, since they were already offered), and built-ins whose text was revised are updated unless
 * the user changed them. `upgraded` says the list should be saved again.
 */
export function loadSnippets(): { list: Snippet[]; upgraded: boolean } {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw && normalizeSnippets(JSON.parse(raw));
    if (saved) {
      const known = new Set(DEFAULT_SNIPPETS.map((d) => d.id));
      const seenIds = readList(SEEN_KEY);
      const seen = new Set(seenIds ?? LEGACY_IDS);
      // An earlier build numbered a new built-in by position, which could leave an id that no built-in has now.
      const list = saved.filter((s) => !(/^d\d+$/.test(s.id) && !known.has(s.id)));
      const fresh = defaults().filter((d) => !seen.has(d.id) && !list.some((s) => s.id === d.id));
      const revised = new Set(readList(REVISED_KEY) ?? []);
      let changed = false;
      for (const r of REVISIONS) {
        if (revised.has(r.key)) continue;
        const s = list.find((x) => x.id === r.id);
        if (s && s.replacement === r.from) { s.replacement = r.to; changed = true; }
      }
      return { list: [...list, ...fresh], upgraded: fresh.length > 0 || changed || list.length !== saved.length || !seenIds || REVISIONS.some((r) => !revised.has(r.key)) };
    }
    // Snippets the user wrote themselves (ids u1, u2…) carry over from the old set.
    const old = OLD_KEYS.map((k) => localStorage.getItem(k)).find(Boolean);
    const mine = (old && normalizeSnippets(JSON.parse(old))?.filter((x) => /^u\d+$/.test(x.id))) || [];
    return { list: [...mine, ...defaults()], upgraded: false };
  } catch {
    return { list: defaults(), upgraded: false }; // unreadable or storage unavailable
  }
}

/** The math snippets in use: the defaults, plus whatever the user added, changed or switched off. Remembered between launches. */
class SnippetStore {
  snippets: Snippet[];
  /** Ready for matching; recomputed whenever a snippet changes, so edits apply to the editor straight away. */
  compiled = $derived.by<Compiled[]>(() => compileSnippets(this.snippets));

  constructor() {
    const { list, upgraded } = loadSnippets();
    this.snippets = $state(list);
    if (upgraded) this.#save();
    settingsSync.register('snippets', {
      get: () => snippetDelta($state.snapshot(this.snippets), DEFAULT_SNIPPETS),
      // Built-ins are offered afresh to a workspace's saved list, so the bookkeeping about what was offered is not needed.
      apply: (v) => { this.snippets = v === undefined ? defaults() : applyDelta(v, defaults()); this.#save(false); }
    });
  }

  #save(sync = true) {
    if (sync) settingsSync.changed();
    try {
      localStorage.setItem(KEY, JSON.stringify($state.snapshot(this.snippets)));
      localStorage.setItem(SEEN_KEY, JSON.stringify(DEFAULT_SNIPPETS.map((d) => d.id)));
      localStorage.setItem(REVISED_KEY, JSON.stringify(REVISIONS.map((r) => r.key)));
    } catch { /* they just won't be remembered */ }
  }

  /** Call after changing a snippet's fields in place. */
  touch() { this.#save(); }

  add(): Snippet {
    const s: Snippet = { id: newSnippetId(this.snippets), trigger: '', replacement: '', mode: 'math', auto: true, word: false, regex: false, visual: false, enabled: true };
    this.snippets.unshift(s);
    return s;
  }
  remove(id: string) { this.snippets = this.snippets.filter((s) => s.id !== id); this.#save(); }
  reset() { this.snippets = defaults(); this.#save(); }
}

export const snippetStore = new SnippetStore();
