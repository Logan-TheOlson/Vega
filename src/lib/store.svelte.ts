import { invoke } from '@tauri-apps/api/core';
import { folderContents, moveFolder, moveNote, type Target } from './folders';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { moveBefore } from './reorder';
import { applyScope, type Draft, type Scope } from './eventedit';
import { CURRENT_VERSION, SUBJECT_COLORS, firstOccurrence, formatDue, nextOccurrence, parseData, ymd, type Attachment, type Data, type Folder, type Note, type Repeat, type Step, type Subject, type SubjectEvent, type Task } from './model';

export { ymd };
export type { Attachment, Folder, Note, Step, Subject, SubjectEvent, Task };

const uid = () => crypto.randomUUID();
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The subject that holds everything not filed under another one. It can't be deleted. */
export const MISC_ID = 'misc';

/** A short message at the bottom of the window, optionally with an action such as Undo. */
export type Toast = { id: number; message: string; action?: { label: string; run: () => void } };

class Store {
  subjects = $state<Subject[]>([]);
  tasks = $state<Task[]>([]);
  notes = $state<Note[]>([]);
  folders = $state<Folder[]>([]);
  events = $state<SubjectEvent[]>([]);
  attachments = $state<Attachment[]>([]);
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
    let adopted = false;
    try {
      const d = parseData(await invoke<string>('load_data'));
      this.subjects = d.subjects;
      this.tasks = d.tasks;
      this.notes = d.notes;
      this.folders = d.folders;
      this.events = d.events;
      this.attachments = d.attachments;
      adopted = this.adoptStrays(true);
    } catch (e) {
      // Never overwrite a file we couldn't understand.
      this.#readOnly = true;
      this.error = `Could not load data (changes won't be saved): ${e}`;
    }
    this.loaded = true;
    if (adopted) this.save();
  }

  /** A plain copy of everything, in the saved shape. */
  #snapshot(): Data {
    return {
      version: CURRENT_VERSION,
      subjects: $state.snapshot(this.subjects),
      tasks: $state.snapshot(this.tasks),
      notes: $state.snapshot(this.notes),
      folders: $state.snapshot(this.folders),
      events: $state.snapshot(this.events),
      attachments: $state.snapshot(this.attachments)
    };
  }

  /** Queues a save shortly after the last change. */
  save() {
    this.adoptStrays();
    if (!this.loaded || this.#readOnly) return;
    this.#dirty = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), 300);
  }

  /** Writes any pending changes now. Safe to call anytime (e.g. on window close). Returns false if the save failed. */
  async flush(): Promise<boolean> {
    clearTimeout(this.#timer);
    if (!this.#dirty || this.#readOnly) return true;
    this.#dirty = false;
    try {
      await invoke('save_data', { json: JSON.stringify(this.#snapshot()) });
      this.error = '';
      return true;
    } catch (e) {
      this.#dirty = true;
      this.error = `Could not save: ${e}`;
      return false;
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
    if (a) {
      this.dismissToast();
      a.run();
      return true;
    }
    // no Undo toast showing: step back through quieter changes (drags, repeat edits)
    const run = this.#undoStack.pop();
    if (!run) return false;
    run();
    this.showToast('Undone', undefined, 1500);
    return true;
  }
  #undoStack: (() => void)[] = [];
  /** Registers how to reverse a change that has no Undo toast; Ctrl+Z runs the most recent one. */
  pushUndo(run: () => void) {
    this.#undoStack.push(run);
    if (this.#undoStack.length > 50) this.#undoStack.shift();
  }

  // ---- Backup ----

  /** Replaces everything with `d`; the previous data is kept for undo. */
  #replaceAll(d: Data) {
    this.subjects = d.subjects;
    this.tasks = d.tasks;
    this.notes = d.notes;
    this.folders = d.folders;
    this.events = d.events;
    this.attachments = d.attachments;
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
      const snap = this.#snapshot();
      await invoke('export_backup', { path, json: JSON.stringify(snap, null, 2) });
      // Attached files go in a folder beside the backup (name.json → name-files), which must be kept with it.
      const ids = snap.attachments.filter((a) => a.kind === 'file').map((a) => a.id);
      if (ids.length) await invoke('export_backup_files', { path, ids });
      this.showToast(ids.length ? `Backup saved, with ${plural(ids.length, 'file')} in a folder beside it` : 'Backup saved', undefined, ids.length ? 10000 : 6000);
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
      const summary = `${plural(incoming.tasks.length, 'task')}, ${plural(incoming.subjects.length, 'subject')}, ${plural(incoming.notes.length, 'note')}, ${plural(incoming.attachments.length, 'file or link')}`;
      const ok = await ask(`Replace your current data with this backup?\n\nThe backup contains ${summary}. A copy of your current data is kept, and you can undo this right after.`, {
        title: 'Import backup', kind: 'warning', okLabel: 'Replace', cancelLabel: 'Cancel'
      });
      if (!ok) return;
      await this.flush();
      await invoke('copy_pre_import');
      const prev = this.#snapshot();
      const fileIds = incoming.attachments.filter((a) => a.kind === 'file').map((a) => a.id);
      let missing: string[] = [];
      if (fileIds.length) missing = await invoke<string[]>('import_backup_files', { path, ids: fileIds });
      // Files that came with neither the backup nor this computer can't be opened, so their entries are dropped.
      if (missing.length) incoming.attachments = incoming.attachments.filter((a) => !missing.includes(a.id));
      this.#replaceAll(incoming);
      const lost = missing.length ? `; ${plural(missing.length, 'file')} not found beside the backup, so left out` : '';
      this.showToast(`Backup imported (${summary})${lost}`, { label: 'Undo', run: () => this.#replaceAll(prev) }, 10000);
    } catch (e) {
      this.showToast(`Could not import backup: ${e}`, undefined, 10000);
    }
  }

  /**
   * Files tasks, notes and folders that belong to no subject under Miscellaneous, creating it when needed
   * (`always` creates it even if nothing needs it).
   */
  adoptStrays(always = false): boolean {
    const stray = this.tasks.some((t) => !t.subjectId) || this.notes.some((n) => !n.subjectId) || this.folders.some((f) => !f.subjectId);
    let changed = stray;
    if ((stray || always) && !this.subjects.some((s) => s.id === MISC_ID)) {
      this.subjects.push({ id: MISC_ID, name: 'Miscellaneous', color: '#a0a8d8', created: Date.now() });
      changed = true;
    }
    if (!stray) return changed;
    for (const t of this.tasks) if (!t.subjectId) t.subjectId = MISC_ID;
    for (const n of this.notes) if (!n.subjectId) n.subjectId = MISC_ID;
    for (const f of this.folders) if (!f.subjectId) f.subjectId = MISC_ID;
    return true;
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
  /** Puts a subject just before another (or last, with null): the order shown in the sidebar. */
  moveSubject(id: string, beforeId: string | null) {
    const next = moveBefore(this.subjects, id, beforeId);
    if (next === this.subjects) return;
    const before = this.subjects.map((x) => x.id);
    this.subjects = next;
    this.save();
    this.pushUndo(() => {
      const byId = new Map(this.subjects.map((x) => [x.id, x]));
      this.subjects = [...before.map((i) => byId.get(i)), ...this.subjects.filter((x) => !before.includes(x.id))].filter((x): x is Subject => !!x);
      this.save();
    });
  }
  updateSubject(s: Subject, patch: Partial<Pick<Subject, 'name' | 'color'>>) {
    Object.assign(s, patch);
    this.save();
  }
  /**
   * Deletes a subject. Its tasks and notes are kept and move to Miscellaneous; its dates, files and links
   * go with it (files are moved to the trash, so Undo brings everything back).
   */
  removeSubject(id: string) {
    const index = this.subjects.findIndex((s) => s.id === id);
    if (index < 0 || id === MISC_ID) return;
    const removed = $state.snapshot(this.subjects[index]) as Subject;
    const tasks = this.tasks.filter((t) => t.subjectId === id).map((t) => t.id);
    const notes = this.notes.filter((n) => n.subjectId === id).map((n) => n.id);
    const folders = this.folders.filter((f) => f.subjectId === id).map((f) => f.id);
    const events = $state.snapshot(this.events.filter((e) => e.subjectId === id)) as SubjectEvent[];
    const attachments = $state.snapshot(this.attachments.filter((a) => a.subjectId === id)) as Attachment[];

    for (const t of this.tasks) if (t.subjectId === id) t.subjectId = null;
    for (const n of this.notes) if (n.subjectId === id) n.subjectId = null;
    for (const f of this.folders) if (f.subjectId === id) f.subjectId = null;
    this.events = this.events.filter((e) => e.subjectId !== id);
    this.attachments = this.attachments.filter((a) => a.subjectId !== id);
    this.subjects = this.subjects.filter((s) => s.id !== id);
    for (const a of attachments) if (a.kind === 'file') this.#fileCall('trash_file', a.id);
    this.save();

    this.showToast(`Subject “${removed.name}” deleted`, {
      label: 'Undo',
      run: () => {
        this.subjects.splice(Math.min(index, this.subjects.length), 0, removed);
        for (const t of this.tasks) if (tasks.includes(t.id) && t.subjectId === MISC_ID) t.subjectId = removed.id;
        for (const n of this.notes) if (notes.includes(n.id) && n.subjectId === MISC_ID) n.subjectId = removed.id;
        for (const f of this.folders) if (folders.includes(f.id) && f.subjectId === MISC_ID) f.subjectId = removed.id;
        this.events.push(...events);
        this.attachments.push(...attachments);
        for (const a of attachments) if (a.kind === 'file') this.#fileCall('restore_file', a.id);
        this.save();
      }
    });
  }

  // ---- Dates / events ----

  addEvent(subjectId: string, title: string, date: string, time: string | null = null, repeat: Repeat | null = null, endTime: string | null = null, description = '', color: string | null = null): string {
    const e: SubjectEvent = { id: uid(), subjectId, title, date, time, ...(time && endTime && endTime > time && { endTime }), ...(description.trim() && { description }), ...(color && { color }), repeat: repeat ? { ...repeat } : null };
    this.events.push(e);
    this.save();
    return e.id;
  }
  /** Edits (or, with a null draft, deletes) one occurrence, it and all after, or all of a repeating date. Ctrl+Z reverses it. */
  editEventScope(id: string, scope: Scope, occurrence: string, draft: Draft | null) {
    const before = $state.snapshot(this.events) as SubjectEvent[];
    const next = applyScope(before, id, scope, occurrence, draft, uid);
    if (next === before) return;
    this.events = next;
    this.save();
    // Undo puts back just this date and drops what the edit created, so anything changed since is left alone.
    const created = next.filter((e) => !before.some((b) => b.id === e.id)).map((e) => e.id);
    const old = before.find((b) => b.id === id);
    const at = before.findIndex((b) => b.id === id);
    this.pushUndo(() => {
      this.events = this.events.filter((e) => !created.includes(e.id));
      const now = this.events.findIndex((e) => e.id === id);
      if (old && now >= 0) this.events[now] = old;
      else if (old) this.events.splice(Math.min(at, this.events.length), 0, old);
      this.save();
    });
  }
  /** Call after editing an event's fields in place. */
  touchEvent() { this.save(); }
  removeEvent(id: string) {
    const index = this.events.findIndex((e) => e.id === id);
    if (index < 0) return;
    const removed = $state.snapshot(this.events[index]) as SubjectEvent;
    this.events.splice(index, 1);
    this.save();
    this.showToast('Date deleted', { label: 'Undo', run: () => { this.events.splice(Math.min(index, this.events.length), 0, removed); this.save(); } });
  }

  // ---- Files and links ----

  /** Fire-and-forget call to the file commands; failures are reported but never block the UI. */
  #fileCall(cmd: 'trash_file' | 'restore_file', id: string) {
    invoke(cmd, { id }).catch((e) => this.showToast(`Could not update a file: ${e}`, undefined, 8000));
  }

  /** Adds a web or mail link. A bare address like "example.com" gets https:// in front. Returns false if it isn't a usable link. */
  addLink(subjectId: string, name: string, address: string): boolean {
    let url = address.trim();
    if (!url) return false;
    if (!/^(https?:\/\/|mailto:)/i.test(url)) url = /^[^\s/]+@[^\s/]+\.[^\s/]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
    try { new URL(url); } catch { return false; }
    const label = name.trim() || url.replace(/^(https?:\/\/|mailto:)/i, '').replace(/\/$/, '');
    this.attachments.push({ id: uid(), subjectId, kind: 'link', name: label, url, added: Date.now() });
    this.save();
    return true;
  }

  /** Copies the given files into Vega and attaches them. */
  async addFiles(subjectId: string, paths: string[]) {
    let added = 0;
    const failures: string[] = [];
    for (const source of paths) {
      const id = uid();
      try {
        const info = await invoke<{ name: string; size: number }>('add_file', { id, source });
        this.attachments.push({ id, subjectId, kind: 'file', name: info.name, size: info.size, added: Date.now() });
        added++;
      } catch (e) {
        failures.push(`${source.split(/[\\/]/).pop()}: ${e}`);
      }
    }
    if (added) this.save();
    if (failures.length) this.showToast(`Could not add ${plural(failures.length, 'file')}. ${failures[0]}`, undefined, 10000);
    else if (added) this.showToast(`${plural(added, 'file')} added`);
  }

  /** Opens the system file picker and attaches whatever was chosen. */
  async pickFiles(subjectId: string) {
    try {
      const picked = await open({ title: 'Add files', multiple: true, directory: false });
      if (!picked) return;
      await this.addFiles(subjectId, Array.isArray(picked) ? picked : [picked]);
    } catch (e) {
      this.showToast(`Could not add files: ${e}`, undefined, 10000);
    }
  }

  async openAttachment(a: Attachment) {
    try {
      if (a.kind === 'file') await invoke('open_file', { id: a.id });
      else await invoke('open_link', { url: a.url });
    } catch (e) {
      this.showToast(String(e), undefined, 8000);
    }
  }

  removeAttachment(id: string) {
    const index = this.attachments.findIndex((a) => a.id === id);
    if (index < 0) return;
    const removed = $state.snapshot(this.attachments[index]) as Attachment;
    this.attachments.splice(index, 1);
    if (removed.kind === 'file') this.#fileCall('trash_file', removed.id);
    this.save();
    this.showToast(removed.kind === 'file' ? 'File removed' : 'Link removed', {
      label: 'Undo',
      run: () => {
        this.attachments.splice(Math.min(index, this.attachments.length), 0, removed);
        if (removed.kind === 'file') this.#fileCall('restore_file', removed.id);
        this.save();
      }
    });
  }

  addTask(title: string, due: string | null, subjectId: string | null = null, description = '', repeat: Repeat | null = null, steps?: Step[]): string {
    // A repeating task needs a due date to repeat from.
    if (steps) repeat = null; // a project is done once, in steps
    const first = due ?? (repeat ? firstOccurrence(repeat, ymd(new Date())) : null);
    const id = uid();
    this.tasks.unshift({ id, title, due: first, done: false, created: Date.now(), subjectId, description, repeat: repeat ? { ...repeat } : null, ...(steps && { steps: steps.map((x) => ({ ...x })) }) });
    this.save();
    return id;
  }

  /** Quietly removes something that was just added (the Undo of the add bar), with no message of its own. */
  discard(kind: 'task' | 'project' | 'date' | 'link' | 'note', id: string) {
    if (kind === 'task' || kind === 'project') this.tasks = this.tasks.filter((t) => t.id !== id);
    else if (kind === 'date') this.events = this.events.filter((e) => e.id !== id);
    else if (kind === 'link') this.attachments = this.attachments.filter((a) => a.id !== id);
    else this.notes = this.notes.filter((n) => n.id !== id);
    this.save();
  }
  // ---- Project steps ----

  /** Ticks a step. Finishing the last one finishes the project; un-ticking one reopens a finished project. */
  toggleStep(t: Task, s: Step) {
    s.done = !s.done;
    if (s.done && t.steps!.every((x) => x.done)) t.done = true;
    else if (!s.done) t.done = false;
    this.save();
  }
  addStep(t: Task, title: string, due: string | null = null) {
    const text = title.trim();
    if (!text) return;
    (t.steps ??= []).push({ id: uid(), title: text, done: false, due });
    t.done = false; // there is something left to do again
    this.save();
  }
  removeStep(t: Task, id: string) {
    t.steps = (t.steps ?? []).filter((x) => x.id !== id);
    if (t.steps.length && t.steps.every((x) => x.done)) t.done = true;
    this.save();
  }
  /** Turns a task into a project (no steps yet), or a project back into a plain task. */
  setProject(t: Task, on: boolean) {
    if (on) { t.steps ??= []; t.repeat = null; } else delete t.steps;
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

  /** A new note at the top of a subject (null = Unfiled), or inside a folder (which decides its subject). */
  addNote(subjectId: string | null = null, folderId: string | null = null): string {
    const folder = folderId ? this.folders.find((f) => f.id === folderId) : undefined;
    const n: Note = { id: uid(), title: '', body: '', updated: Date.now(), subjectId: folder ? folder.subjectId : subjectId, folderId: folder ? folder.id : null };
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

  // ---- Note folders ----

  folder(id: string | null) { return id ? this.folders.find((f) => f.id === id) : undefined; }

  /** A new, empty folder inside a folder or at the top of a subject. */
  addFolder(name: string, target: Target): string | null {
    const parent = target.kind === 'folder' ? this.folders.find((f) => f.id === target.id) : undefined;
    if (target.kind === 'folder' && !parent) return null;
    const f: Folder = {
      id: uid(), name: name.trim() || 'New folder', parentId: parent ? parent.id : null,
      subjectId: parent ? parent.subjectId : target.kind === 'root' ? target.subjectId : null, created: Date.now()
    };
    this.folders.push(f);
    this.save();
    return f.id;
  }
  renameFolder(id: string, name: string) {
    const f = this.folder(id);
    const clean = name.trim();
    if (!f || !clean || f.name === clean) return;
    f.name = clean;
    this.save();
  }
  moveNoteTo(id: string, target: Target): boolean {
    const n = this.notes.find((x) => x.id === id);
    if (!n || !moveNote(n, this.folders, target)) return false;
    this.save();
    return true;
  }
  moveFolderTo(id: string, target: Target): boolean {
    const f = this.folder(id);
    if (!f || !moveFolder(f, this.folders, this.notes, target)) return false;
    this.save();
    return true;
  }
  /** What deleting a folder would remove (for the confirmation). */
  folderContents(id: string) { return folderContents(this.folders, this.notes, id); }
  /** Deletes a folder together with every folder and note inside it. Undo puts it all back. */
  removeFolder(id: string) {
    const { folders, notes } = this.folderContents(id);
    if (!folders.length) return;
    const gone = $state.snapshot({ folders, notes }) as { folders: Folder[]; notes: Note[] };
    const folderIds = new Set(folders.map((f) => f.id));
    const noteIds = new Set(notes.map((n) => n.id));
    const name = this.folder(id)!.name;
    this.folders = this.folders.filter((f) => !folderIds.has(f.id));
    this.notes = this.notes.filter((n) => !noteIds.has(n.id));
    this.save();
    const what = notes.length ? ` and ${plural(notes.length, 'note')}` : '';
    this.showToast(`Folder “${name}”${what} deleted`, {
      label: 'Undo',
      run: () => { this.folders.push(...gone.folders); this.notes.push(...gone.notes); this.save(); }
    });
  }
}

export const store = new Store();
