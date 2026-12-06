import { HEADING_DEFAULTS, normalizeHeadingColors } from './headings';

import { settingsSync } from './settings.svelte';

const KEY = 'vega.headings';

function load(): string[] {
  try { return normalizeHeadingColors(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return [...HEADING_DEFAULTS]; }
}

/** Heading colors for notes, chosen in Settings and remembered. Applied as the CSS variables --h1 … --h6. */
class HeadingColors {
  colors = $state<string[]>(load());

  constructor() {
    this.#apply();
    settingsSync.register('headings', {
      get: () => $state.snapshot(this.colors),
      apply: (v) => { this.colors = normalizeHeadingColors(v ?? null); this.#save(false); }
    });
  }

  set(level: number, color: string) {
    this.colors = normalizeHeadingColors(this.colors.map((c, i) => (i === level ? color : c)));
    this.#save();
  }
  reset() { this.colors = [...HEADING_DEFAULTS]; this.#save(); }

  #save(sync = true) {
    this.#apply();
    try { localStorage.setItem(KEY, JSON.stringify(this.colors)); } catch { /* not remembered */ }
    if (sync) settingsSync.changed();
  }
  #apply() {
    this.colors.forEach((c, i) => document.documentElement.style.setProperty(`--h${i + 1}`, c));
  }
}

export const headingColors = new HeadingColors();
