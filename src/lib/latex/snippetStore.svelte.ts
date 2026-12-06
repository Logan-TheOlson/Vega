import { DEFAULT_SNIPPETS } from './defaultSnippets';
import { compileSnippets, newSnippetId, normalizeSnippets, type Compiled, type Snippet } from './snippets';

const KEY = 'vega.snippets.v3';
/** Earlier saved copies held an older default set, which is not reused; only the user's own snippets carry over. */
const OLD_KEYS = ['vega.snippets.v2', 'vega.snippets.v1'];

/** How many built-in snippets the saved list has already had the chance to include (see `load`). */
const SEEN_KEY = 'vega.snippets.seen';
/** The size of the built-in set before new ones were tracked; a saved list from then has these and no more. */
const BUILTIN_BEFORE_TRACKING = 236;

const defaults = (): Snippet[] => structuredClone(DEFAULT_SNIPPETS);

/**
 * The saved snippets, or the defaults. Built-in snippets added in a later version are appended to a saved list once
 * (ones the user deleted stay deleted, since they were already seen). `upgraded` says the list should be saved again.
 */
export function loadSnippets(): { list: Snippet[]; upgraded: boolean } {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw && normalizeSnippets(JSON.parse(raw));
    if (saved) {
      const seen = Number(localStorage.getItem(SEEN_KEY)) || BUILTIN_BEFORE_TRACKING;
      const fresh = defaults().slice(seen).filter((d) => !saved.some((s) => s.id === d.id));
      return { list: [...saved, ...fresh], upgraded: DEFAULT_SNIPPETS.length > seen };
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
  }

  #save() {
    try {
      localStorage.setItem(KEY, JSON.stringify($state.snapshot(this.snippets)));
      localStorage.setItem(SEEN_KEY, String(DEFAULT_SNIPPETS.length));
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
