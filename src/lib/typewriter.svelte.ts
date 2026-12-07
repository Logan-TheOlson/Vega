import { normalizeTypewriter, type TypewriterMode } from './typewriter';
import { settingsSync } from './settingsSync.svelte';

const KEY = 'vega.typewriter';

/** Where typing is kept on screen in notes. A setting, kept with the workspace. */
class Typewriter {
  mode = $state<TypewriterMode>(normalizeTypewriter((() => { try { return localStorage.getItem(KEY); } catch { return null; } })()));

  constructor() {
    settingsSync.register('typewriter', { get: () => this.mode, apply: (v) => this.#set(normalizeTypewriter(v)) });
  }

  set(mode: TypewriterMode) { this.#set(mode); settingsSync.changed(); }

  #set(mode: TypewriterMode) {
    this.mode = mode;
    try { localStorage.setItem(KEY, mode); } catch { /* not remembered */ }
  }
}

export const typewriter = new Typewriter();
