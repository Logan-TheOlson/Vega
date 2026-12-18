import { normalizeMinutes } from './autosave';
import { settingsSync } from './settingsSync.svelte';
import { store } from './store.svelte';
import { KEYS, load, save } from './persist';

/** Notes are saved when closed and every few minutes while open. The interval is a setting, kept with the workspace. */
class Autosave {
  minutes = $state(normalizeMinutes((() => { const v = load(KEYS.autosave); return v === null ? 0 : Number(v); })()));
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    this.#restart();
    settingsSync.register('autosave', { get: () => this.minutes, apply: (v) => this.#set(normalizeMinutes(v)) });
  }

  set(minutes: number) { this.#set(normalizeMinutes(minutes)); settingsSync.changed(); }

  #set(minutes: number) {
    this.minutes = minutes;
    save(KEYS.autosave, String(minutes));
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
