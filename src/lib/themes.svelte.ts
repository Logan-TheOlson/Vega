import { CUSTOM_ID, THEMES, DEFAULT_THEME, cssVars, normalizeColors, normalizeSaved, type Colors, type ThemeKey } from './themes';

import { settingsSync } from './settings.svelte';

const KEY = 'vega.theme';

function load() {
  try { return normalizeSaved(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return normalizeSaved(null); }
}

/** The color theme, chosen in Settings and remembered. Applied as CSS variables on the page. */
class ThemeStore {
  #saved = $state(load());

  constructor() {
    this.#apply();
    settingsSync.register('theme', {
      get: () => this.#saved,
      apply: (v) => { this.#saved = normalizeSaved(v); this.#save(false); }
    });
  }

  get id() { return this.#saved.id; }
  get custom() { return this.#saved.custom; }
  get light() { return this.#saved.id === CUSTOM_ID ? this.#saved.customLight : (THEMES.find((t) => t.id === this.#saved.id) ?? DEFAULT_THEME).light; }
  /** The colors in use right now. */
  get colors(): Colors {
    return this.#saved.id === CUSTOM_ID ? this.#saved.custom : (THEMES.find((t) => t.id === this.#saved.id) ?? DEFAULT_THEME).colors;
  }

  choose(id: string) {
    if (id === CUSTOM_ID) this.#toCustom();
    else this.#saved = { ...this.#saved, id };
    this.#save();
  }
  /** Changes one color. Editing a ready-made theme makes a custom one from it, so the original is never altered. */
  setColor(key: ThemeKey, value: string) {
    if (this.#saved.id !== CUSTOM_ID) this.#toCustom();
    this.#saved = { ...this.#saved, custom: normalizeColors({ ...this.#saved.custom, [key]: value }, this.#saved.custom) };
    this.#save();
  }
  setLight(light: boolean) {
    if (this.#saved.id !== CUSTOM_ID) this.#toCustom();
    this.#saved = { ...this.#saved, customLight: light };
    this.#save();
  }

  #toCustom() {
    this.#saved = { id: CUSTOM_ID, custom: { ...this.colors }, customLight: this.light };
  }
  #save(sync = true) {
    this.#apply();
    try { localStorage.setItem(KEY, JSON.stringify(this.#saved)); } catch { /* not remembered */ }
    if (sync) settingsSync.changed();
  }
  #apply() {
    const root = document.documentElement;
    for (const [k, v] of Object.entries(cssVars(this.colors, this.light))) root.style.setProperty(k, v);
  }
}

export const themeStore = new ThemeStore();
