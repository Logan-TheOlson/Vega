import { normalizeMinutes } from './autosave';
import { settingsSync } from './settingsSync.svelte';
import { store } from './store.svelte';

const KEY = 'vega.autosave';

/** Notes are saved when closed and every few minutes while open. The interval is a setting, kept with the workspace. */
class Autosave {
  minutes = $state(normalizeMinutes((() => { try { return localStorage.getItem(KEY) === null ? 0 : Number(localStorage.getItem(KEY)); } catch { return 0; } })()));
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    this.#restart();
    settingsSync.register('autosave', { get: () => this.minutes, apply: (v) => this.#set(normalizeMinutes(v)) });
  }

  set(minutes: number) { this.#set(normalizeMinutes(minutes)); settingsSync.changed(); }

  #set(minutes: number) {
    this.minutes = minutes;
    try { localStorage.setItem(KEY, String(minutes)); } catch { /* not remembered */ }
    this.#restart();
  }
  #restart() {
    clearInterval(this.#timer);
    store.saveNotesAtOnce = this.minutes === 0;
    if (this.minutes === 0) return;
    this.#timer = setInterval(() => void store.workspace.flush(), this.minutes * 60_000);
  }
}

export const autosave = new Autosave();
