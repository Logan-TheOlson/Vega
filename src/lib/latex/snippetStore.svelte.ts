import { DEFAULT_SNIPPETS } from './defaultSnippets';
import { compileSnippets, newSnippetId, normalizeSnippets, type Compiled, type Snippet } from './snippets';

const KEY = 'vega.snippets.v3';
/** Earlier saved copies held an older default set, which is not reused; only the user's own snippets carry over. */
const OLD_KEYS = ['vega.snippets.v2', 'vega.snippets.v1'];

const defaults = (): Snippet[] => structuredClone(DEFAULT_SNIPPETS);

function load(): Snippet[] {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw && normalizeSnippets(JSON.parse(raw));
    if (saved) return saved;
    // Snippets the user wrote themselves (ids u1, u2…) carry over from the old set.
    const old = OLD_KEYS.map((k) => localStorage.getItem(k)).find(Boolean);
    const mine = (old && normalizeSnippets(JSON.parse(old))?.filter((x) => /^u\d+$/.test(x.id))) || [];
    return [...mine, ...defaults()];
  } catch {
    return defaults(); // unreadable or storage unavailable
  }
}

/** The math snippets in use: the defaults, plus whatever the user added, changed or switched off. Remembered between launches. */
class SnippetStore {
  snippets = $state<Snippet[]>(load());
  /** Ready for matching; recomputed whenever a snippet changes, so edits apply to the editor straight away. */
  compiled = $derived.by<Compiled[]>(() => compileSnippets(this.snippets));

  #save() {
    try { localStorage.setItem(KEY, JSON.stringify($state.snapshot(this.snippets))); } catch { /* they just won't be remembered */ }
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
