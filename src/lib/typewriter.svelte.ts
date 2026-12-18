import { normalizeTypewriter, type TypewriterMode } from './typewriter';
import { settingsSync } from './settingsSync.svelte';
import { KEYS, load, save } from './persist';

/** Where typing is kept on screen in notes. A setting, kept with the workspace. */
class Typewriter {
  mode = $state<TypewriterMode>(normalizeTypewriter(load(KEYS.typewriter)));

  constructor() {
    settingsSync.register('typewriter', { get: () => this.mode, apply: (v) => this.#set(normalizeTypewriter(v)) });
  }

  set(mode: TypewriterMode) { this.#set(mode); settingsSync.changed(); }

  #set(mode: TypewriterMode) {
    this.mode = mode;
    save(KEYS.typewriter, mode);
  }
}

export const typewriter = new Typewriter();
