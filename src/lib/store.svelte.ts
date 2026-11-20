import { invoke } from '@tauri-apps/api/core';
import { CURRENT_VERSION, SUBJECT_COLORS, parseData, ymd, type Data, type Note, type Subject, type Task } from './model';

export { ymd };
export type { Note, Subject, Task };

const uid = () => crypto.randomUUID();

class Store {
  subjects = $state<Subject[]>([]);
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
      this.subjects = d.subjects;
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
    const data: Data = { version: CURRENT_VERSION, subjects: $state.snapshot(this.subjects), tasks: $state.snapshot(this.tasks), notes: $state.snapshot(this.notes) };
    try {
      await invoke('save_data', { json: JSON.stringify(data) });
      this.error = '';
    } catch (e) {
      this.#dirty = true;
      this.error = `Could not save: ${e}`;
    }
  }

  subject(id: string | null): Subject | undefined {
    return id ? this.subjects.find((s) => s.id === id) : undefined;
  }
  addSubject(name: string, color?: string): string {
    const s: Subject = { id: uid(), name, color: color ?? SUBJECT_COLORS[this.subjects.length % SUBJECT_COLORS.length], created: Date.now() };
    this.subjects.push(s);
    this.save();
    return s.id;
  }
  updateSubject(s: Subject, patch: Partial<Pick<Subject, 'name' | 'color'>>) {
    Object.assign(s, patch);
    this.save();
  }
  /** Deletes a subject; its tasks are kept and become unassigned. */
  removeSubject(id: string) {
    for (const t of this.tasks) if (t.subjectId === id) t.subjectId = null;
    this.subjects = this.subjects.filter((s) => s.id !== id);
    this.save();
  }

  addTask(title: string, due: string | null, subjectId: string | null = null, description = '') {
    this.tasks.unshift({ id: uid(), title, due, done: false, created: Date.now(), subjectId, description });
    this.save();
  }
  /** Call after editing a task's fields in place. */
  touchTask() { this.save(); }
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
