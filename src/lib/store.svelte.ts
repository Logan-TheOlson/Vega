import { invoke } from '@tauri-apps/api/core';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { CURRENT_VERSION, SUBJECT_COLORS, firstOccurrence, formatDue, nextOccurrence, parseData, ymd, type Data, type Note, type Repeat, type Subject, type Task } from './model';

export { ymd };
export type { Note, Subject, Task };

const uid = () => crypto.randomUUID();
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A short message at the bottom of the window, optionally with an action such as Undo. */
export type Toast = { id: number; message: string; action?: { label: string; run: () => void } };

class Store {
  subjects = $state<Subject[]>([]);
  tasks = $state<Task[]>([]);
  notes = $state<Note[]>([]);
  loaded = $state(false);
  error = $state('');
  toast = $state<Toast | null>(null);
  #toastTimer: ReturnType<typeof setTimeout> | undefined;
  #toastId = 0;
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

  // ---- Toasts and undo ----

  showToast(message: string, action?: Toast['action'], ms = 6000) {
    clearTimeout(this.#toastTimer);
    this.toast = { id: ++this.#toastId, message, action };
    this.#toastTimer = setTimeout(() => (this.toast = null), ms);
  }
  dismissToast() {
    clearTimeout(this.#toastTimer);
    this.toast = null;
  }
  /** Runs the visible toast's action (Undo), if it has one. Returns whether anything ran. */
  undo(): boolean {
    const a = this.toast?.action;
    if (!a) return false;
    this.dismissToast();
    a.run();
    return true;
  }

  // ---- Backup ----

  /** Replaces everything with `d`; the previous data is kept for undo. */
  #replaceAll(d: Data) {
    this.subjects = d.subjects;
    this.tasks = d.tasks;
    this.notes = d.notes;
    this.save();
  }

  async exportBackup() {
    try {
      await this.flush();
      const path = await save({
        title: 'Save Vega backup',
        defaultPath: `vega-backup-${ymd(new Date())}.json`,
        filters: [{ name: 'Vega backup', extensions: ['json'] }]
      });
      if (!path) return;
      const data: Data = { version: CURRENT_VERSION, subjects: $state.snapshot(this.subjects), tasks: $state.snapshot(this.tasks), notes: $state.snapshot(this.notes) };
      await invoke('export_backup', { path, json: JSON.stringify(data, null, 2) });
      this.showToast('Backup saved');
    } catch (e) {
      this.showToast(`Could not save backup: ${e}`, undefined, 10000);
    }
  }

  async importBackup() {
    if (this.#readOnly) {
      this.showToast("Vega couldn't read your data file, so importing is turned off to protect it.", undefined, 10000);
      return;
    }
    try {
      const path = await open({ title: 'Import Vega backup', multiple: false, directory: false, filters: [{ name: 'Vega backup', extensions: ['json'] }] });
      if (!path || Array.isArray(path)) return;
      const incoming = parseData(await invoke<string>('read_backup', { path }));
      const summary = `${plural(incoming.tasks.length, 'task')}, ${plural(incoming.subjects.length, 'subject')}, ${plural(incoming.notes.length, 'note')}`;
      const ok = await ask(`Replace your current data with this backup?\n\nThe backup contains ${summary}. A copy of your current data is kept, and you can undo this right after.`, {
        title: 'Import backup', kind: 'warning', okLabel: 'Replace', cancelLabel: 'Cancel'
      });
      if (!ok) return;
      await this.flush();
      await invoke('copy_pre_import');
      const prev: Data = { version: CURRENT_VERSION, subjects: $state.snapshot(this.subjects), tasks: $state.snapshot(this.tasks), notes: $state.snapshot(this.notes) };
      this.#replaceAll(incoming);
      this.showToast(`Backup imported (${summary})`, { label: 'Undo', run: () => this.#replaceAll(prev) }, 10000);
    } catch (e) {
      this.showToast(`Could not import backup: ${e}`, undefined, 10000);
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
    const index = this.subjects.findIndex((s) => s.id === id);
    if (index < 0) return;
    const removed = $state.snapshot(this.subjects[index]) as Subject;
    const affected = this.tasks.filter((t) => t.subjectId === id).map((t) => t.id);
    for (const t of this.tasks) if (t.subjectId === id) t.subjectId = null;
    this.subjects = this.subjects.filter((s) => s.id !== id);
    this.save();
    this.showToast(`Subject “${removed.name}” deleted`, {
      label: 'Undo',
      run: () => {
        this.subjects.splice(Math.min(index, this.subjects.length), 0, removed);
        for (const t of this.tasks) if (affected.includes(t.id) && !t.subjectId) t.subjectId = removed.id;
        this.save();
      }
    });
  }

  addTask(title: string, due: string | null, subjectId: string | null = null, description = '', repeat: Repeat | null = null) {
    // A repeating task needs a due date to repeat from.
    const first = due ?? (repeat ? firstOccurrence(repeat, ymd(new Date())) : null);
    this.tasks.unshift({ id: uid(), title, due: first, done: false, created: Date.now(), subjectId, description, repeat: repeat ? { ...repeat } : null });
    this.save();
  }
  /** Call after editing a task's fields in place. */
  touchTask() { this.save(); }
  /**
   * Ticks a task on or off. Completing a repeating task creates its next occurrence; un-ticking it
   * removes that occurrence again (unless it has already been completed itself).
   */
  toggleTask(t: Task) {
    t.done = !t.done;
    if (t.done && t.repeat) this.#spawnNext(t);
    else if (!t.done && t.nextId) this.#dropSpawned(t);
    this.save();
  }
  #spawnNext(t: Task) {
    if (t.nextId && this.tasks.some((x) => x.id === t.nextId && !x.done)) return; // already scheduled
    const due = nextOccurrence(t.repeat!, t.due, ymd(new Date()));
    if (t.repeat!.until && due > t.repeat!.until) {
      // The series has reached its end date: this was the last occurrence.
      this.showToast(`That was the last one: the repeat ends ${formatDue(t.repeat!.until)}`, { label: 'Undo', run: () => this.toggleTask(t) });
      return;
    }
    const next: Task = {
      id: uid(), title: t.title, description: t.description, subjectId: t.subjectId,
      repeat: $state.snapshot(t.repeat) as Repeat, due, done: false, created: Date.now()
    };
    this.tasks.unshift(next);
    t.nextId = next.id;
    this.showToast(`Repeats: next one is due ${formatDue(due)}`, { label: 'Undo', run: () => this.toggleTask(t) });
  }
  #dropSpawned(t: Task) {
    const id = t.nextId;
    t.nextId = null;
    if (id && this.tasks.some((x) => x.id === id && !x.done)) this.tasks = this.tasks.filter((x) => x.id !== id);
  }
  removeTask(id: string) {
    const index = this.tasks.findIndex((t) => t.id === id);
    if (index < 0) return;
    const removed = $state.snapshot(this.tasks[index]) as Task;
    this.tasks.splice(index, 1);
    this.save();
    this.showToast('Task deleted', { label: 'Undo', run: () => { this.tasks.splice(Math.min(index, this.tasks.length), 0, removed); this.save(); } });
  }
  clearDone() {
    const removed = this.tasks.map((t, i) => ({ t: $state.snapshot(t) as Task, i })).filter((x) => x.t.done);
    if (!removed.length) return;
    this.tasks = this.tasks.filter((t) => !t.done);
    this.save();
    // Re-insert in original order so every task returns to its old position.
    this.showToast(`${plural(removed.length, 'completed task')} cleared`, {
      label: 'Undo',
      run: () => { for (const { t, i } of removed) this.tasks.splice(Math.min(i, this.tasks.length), 0, t); this.save(); }
    });
  }

  addNote(): string {
    const n: Note = { id: uid(), title: '', body: '', updated: Date.now() };
    this.notes.unshift(n);
    this.save();
    return n.id;
  }
  touchNote(n: Note) { n.updated = Date.now(); this.save(); }
  removeNote(id: string) {
    const index = this.notes.findIndex((n) => n.id === id);
    if (index < 0) return;
    const removed = $state.snapshot(this.notes[index]) as Note;
    this.notes.splice(index, 1);
    this.save();
    this.showToast('Note deleted', { label: 'Undo', run: () => { this.notes.splice(Math.min(index, this.notes.length), 0, removed); this.save(); } });
  }
}

export const store = new Store();
