import { invoke } from '@tauri-apps/api/core';
import { parseSettings, writeSettings } from './settings';

/** A part of the settings that lives in the workspace file. `apply(undefined)` means "nothing saved": back to the default. */
export type Section = { get: () => unknown; apply: (saved: unknown) => void };

/**
 * Keeps the workspace's settings file and the app's settings in step. Stores register a section and call `changed()`
 * after they change; the file is rewritten shortly after. `load()` makes the app follow the file, which is how a
 * workspace brought from another computer (or a cloud folder) brings its settings with it.
 */
class SettingsSync {
  #sections = new Map<string, Section>();
  #file: Record<string, unknown> = {};
  #ready = false;
  /** Set when the file exists but cannot be read: it is left alone rather than overwritten. */
  #blocked = false;
  #last = '';
  /** A change has been made that the file does not have yet. */
  #pending = false;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #io: Promise<unknown> = Promise.resolve();

  /** A section registered after the file was read gets its saved value straight away. */
  register(name: string, section: Section) {
    this.#sections.set(name, section);
    if (this.#ready) section.apply(this.#file[name]);
  }

  changed() {
    if (!this.#ready || this.#blocked) return;
    this.#pending = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.flush(), 400);
  }

  /**
   * Reads the file and applies it. With `adoptLocal`, a workspace that has no settings file yet takes this app's
   * current settings (an upgrade, or a new workspace); without it, such a workspace starts from the defaults.
   */
  async load(adoptLocal: boolean) {
    await this.flush();
    const text = await invoke<string>('read_settings').catch(() => '');
    const file = parseSettings(text);
    this.#blocked = !!text.trim() && !file;
    this.#file = file ?? {};
    this.#last = text;
    if (!file && adoptLocal && !this.#blocked) { this.#ready = true; this.#pending = true; await this.flush(); return; }
    this.#ready = false; // applying must not write back
    for (const [name, s] of this.#sections) s.apply(this.#file[name]);
    this.#pending = false;
    this.#ready = true;
  }

  /** Writes now if anything differs from the file. */
  flush(): Promise<void> {
    clearTimeout(this.#timer);
    if (!this.#ready || this.#blocked || !this.#pending) return this.#io as Promise<void>;
    this.#pending = false;
    const run = this.#io.then(async () => {
      const { version: _v, ...others } = this.#file;
      const sections = { ...others, ...Object.fromEntries([...this.#sections].map(([n, s]) => [n, s.get()])) };
      const text = writeSettings(sections);
      if (text === this.#last) return;
      await invoke('write_settings', { json: text });
      this.#last = text;
      this.#file = JSON.parse(text);
    }).catch(() => {});
    this.#io = run;
    return run;
  }
}

export const settingsSync = new SettingsSync();
