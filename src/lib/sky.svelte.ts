import { choiceFor, defaultSky, normalizeSky, type SceneChoice, type SkyParts, type SkySettings } from './sky';
import { settingsSync } from './settingsSync.svelte';

const KEY = 'vega.sky';

/** Which parts of the night sky are shown, and which scene each page has. A setting, kept with the workspace. */
class Sky {
  #all = $state<SkySettings>((() => { try { const s = localStorage.getItem(KEY); return s ? normalizeSky(JSON.parse(s)) : defaultSky(); } catch { return defaultSky(); } })());

  constructor() {
    settingsSync.register('sky', { get: () => $state.snapshot(this.#all), apply: (v) => this.#set(normalizeSky(v)) });
  }

  get parts(): SkyParts { return this.#all; }
  get scenes() { return this.#all.scenes; }
  get varied() { return this.#all.varied; }
  get any() { return this.parts.stars || this.parts.shooting || this.parts.constellations; }

  choice(page: 'today' | 'calendar' | { subject: string }): SceneChoice { return choiceFor(this.#all.scenes, page); }

  toggle(key: keyof SkyParts, on: boolean) { this.#set({ ...this.#all, [key]: on }); settingsSync.changed(); }

  setVaried(on: boolean) { this.#set({ ...this.#all, varied: on }); settingsSync.changed(); }

  setPage(page: 'today' | 'calendar' | 'subjects', c: SceneChoice) {
    this.#set({ ...this.#all, scenes: { ...this.#all.scenes, [page]: c } });
    settingsSync.changed();
  }

  /** `null` puts the subject back to following the subjects' general choice. */
  setSubject(id: string, c: SceneChoice | null) {
    const bySubject = { ...this.#all.scenes.bySubject };
    if (c === null) delete bySubject[id]; else bySubject[id] = c;
    this.#set({ ...this.#all, scenes: { ...this.#all.scenes, bySubject } });
    settingsSync.changed();
  }

  #set(all: SkySettings) {
    this.#all = all;
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* not remembered */ }
  }
}

export const sky = new Sky();
