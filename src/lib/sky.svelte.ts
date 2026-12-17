import { defaultSky, normalizeSky, type SkyParts } from './sky';
import { settingsSync } from './settingsSync.svelte';

const KEY = 'vega.sky';

/** Which parts of the night sky are shown. A setting, kept with the workspace. */
class Sky {
  parts = $state<SkyParts>((() => { try { const s = localStorage.getItem(KEY); return s ? normalizeSky(JSON.parse(s)) : defaultSky(); } catch { return defaultSky(); } })());

  constructor() {
    settingsSync.register('sky', { get: () => $state.snapshot(this.parts), apply: (v) => this.#set(normalizeSky(v)) });
  }

  get any() { return this.parts.stars || this.parts.shooting || this.parts.constellations; }

  toggle(key: keyof SkyParts, on: boolean) { this.#set({ ...this.parts, [key]: on }); settingsSync.changed(); }

  #set(parts: SkyParts) {
    this.parts = parts;
    try { localStorage.setItem(KEY, JSON.stringify(parts)); } catch { /* not remembered */ }
  }
}

export const sky = new Sky();
