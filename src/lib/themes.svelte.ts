import { CUSTOM_ID, SYSTEM_ID, SYSTEM_LIGHT, THEMES, DEFAULT_THEME, cssVars, normalizeColors, normalizeSaved, type Colors, type MyTheme, type ThemeKey } from './themes';

import { settingsSync } from './settingsSync.svelte';

const KEY = 'vega.theme';

function load() {
  try { return normalizeSaved(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return normalizeSaved(null); }
}

/** The color theme, chosen in Settings and remembered. Applied as CSS variables on the page. */
class ThemeStore {
  #saved = $state(load());

  constructor() {
    this.#apply();
    // While following the system, the theme changes when the system's does.
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (this.#saved.id === SYSTEM_ID) this.#apply(); });
    settingsSync.register('theme', {
      get: () => this.#saved,
      apply: (v) => { this.#saved = normalizeSaved(v); this.#save(false); }
    });
  }

  get id() { return this.#saved.id; }
  get custom() { return this.#saved.custom; }
  /** The themes the user saved. */
  get mine() { return this.#saved.mine; }
  get light() { return this.#current().light; }
  /** The colors in use right now. */
  get colors(): Colors { return this.#current().colors; }
  #current(): { light: boolean; colors: Colors } {
    const s = this.#saved;
    if (s.id === SYSTEM_ID) {
      const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      return THEMES.find((t) => t.id === (dark ? DEFAULT_THEME.id : SYSTEM_LIGHT)) ?? DEFAULT_THEME;
    }
    if (s.id === CUSTOM_ID) return { light: s.customLight, colors: s.custom };
    return THEMES.find((t) => t.id === s.id) ?? s.mine.find((m) => m.id === s.id) ?? DEFAULT_THEME;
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

  /** Keeps the colors being edited as a theme of their own, and switches to it. */
  saveCurrent(name: string) {
    const t: MyTheme = { id: `my-${Date.now().toString(36)}`, name: name.trim().slice(0, 40) || 'My theme', light: this.light, colors: { ...this.colors } };
    this.#saved = { ...this.#saved, id: t.id, mine: [...this.#saved.mine, t] };
    this.#save();
  }
  /** Deletes a saved theme; if it was in use, the colors stay as an unsaved custom theme. */
  removeMine(id: string) {
    const was = this.#saved.id === id;
    if (was) this.#toCustom();
    this.#saved = { ...this.#saved, mine: this.#saved.mine.filter((m) => m.id !== id) };
    this.#save();
  }

  #toCustom() {
    this.#saved = { ...this.#saved, id: CUSTOM_ID, custom: { ...this.colors }, customLight: this.light };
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
