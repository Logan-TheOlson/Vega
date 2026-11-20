import { invoke } from '@tauri-apps/api/core';
import { CURRENT_VERSION, parseData, ymd, type Data, type Note, type Task } from './model';

export { ymd };
export type { Note, Task };

const uid = () => crypto.randomUUID();

class Store {
  tasks = $state<Task[]>([]);
  notes = $state<Note[]>([]);
  loaded = $state(false);
  error = $state('');
  #timer: ReturnType<typeof setTimeout> | undefined;
  #dirty = false;
  /** Set when loading failed on a file we must not overwrite. */
  #readOnly = false;

  async init() {
    try {
      const d = parseData(await invoke<string>('load_data'));
      this.tasks = d.tasks;
      this.notes = d.notes;
    } catch (e) {
      // Never overwrite a file we couldn't understand.
      this.#readOnly = true;
      this.error = `Could not load data (changes won't be saved): ${e}`;
    }
    this.loaded = true;
  }

  /** Queues a save shortly after the last change. */
  save() {
    if (!this.loaded || this.#readOnly) return;
    this.#dirty = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), 300);
  }

  /** Writes any pending changes now. Safe to call anytime (e.g. on window close). */
  async flush() {
    clearTimeout(this.#timer);
    if (!this.#dirty || this.#readOnly) return;
    this.#dirty = false;
    const data: Data = { version: CURRENT_VERSION, tasks: $state.snapshot(this.tasks), notes: $state.snapshot(this.notes) };
    try {
      await invoke('save_data', { json: JSON.stringify(data) });
      this.error = '';
    } catch (e) {
      this.#dirty = true;
      this.error = `Could not save: ${e}`;
    }
  }

  addTask(title: string, due: string | null) {
    this.tasks.unshift({ id: uid(), title, due, done: false, created: Date.now() });
    this.save();
  }
  toggleTask(t: Task) { t.done = !t.done; this.save(); }
  removeTask(id: string) { this.tasks = this.tasks.filter((t) => t.id !== id); this.save(); }
  clearDone() { this.tasks = this.tasks.filter((t) => !t.done); this.save(); }

  addNote(): string {
    const n: Note = { id: uid(), title: '', body: '', updated: Date.now() };
    this.notes.unshift(n);
    this.save();
    return n.id;
  }
  touchNote(n: Note) { n.updated = Date.now(); this.save(); }
  removeNote(id: string) { this.notes = this.notes.filter((n) => n.id !== id); this.save(); }
}

export const store = new Store();
