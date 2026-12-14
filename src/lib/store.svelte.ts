import { invoke } from '@tauri-apps/api/core';
import { folderContents, moveFolder, moveNote, type Target } from './folders';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { moveBefore } from './reorder';
import { spreadSteps } from './project';
import { applyScope, type Draft, type Scope } from './eventedit';
import { applyRenames, assignDirs, diffTree, fromTree, owned, renamesFor, sameTree, toTree, uniqueAttachmentNames, type Files } from './workspace';
import type { IcsEvent, IcsTask } from './ics';
import { settingsSync } from './settingsSync.svelte';
import { IMAGE_SRC, externalize, imageName, imageNames, inline } from './images';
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
  /** Where saving stands, for the note's "Saving…" / "Saved" label: changes waiting, being written, all on disk, or failed. */
  saveStatus = $state<'saved' | 'pending' | 'saving' | 'error'>('saved');
  toast = $state<Toast | null>(null);
  #toastTimer: ReturnType<typeof setTimeout> | undefined;
  #toastId = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #dirty = false;
  /** Set when loading failed on a file we must not overwrite. */
  #readOnly = false;

  /** The text on disk as last read or written, keyed by path (see workspace.ts). */
  #disk: Files = new Map();
  /** The folder of each subject that exists on disk. */
  #diskDirs = new Map<string, string>();
  /** Folders chosen for subjects not on disk yet (files can be added to them before they are saved). */
  #dirs = new Map<string, string>();
  #io: Promise<unknown> = Promise.resolve();

  /** Runs disk work one piece at a time, so a save, a refresh and a file copy never overlap. */
  #serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.#io.then(fn, fn);
    this.#io = run.catch(() => {});
    return run;
  }

  /** The folder a subject's files live in. */
  #dirFor(subjectId: string): string {
    const d = this.#diskDirs.get(subjectId);
    if (d) return d;
    this.#dirs = assignDirs(this.subjects, this.#dirs);
    return this.#dirs.get(subjectId)!;
  }

  async #readDisk(): Promise<Files> {
    const entries = await invoke<{ path: string; content: string }[]>('read_workspace');
    return new Map(entries.filter((e) => owned(e.path)).map((e) => [e.path, e.content]));
  }

  #install(d: Data) {
    this.subjects = d.subjects;
    this.tasks = d.tasks;
    this.notes = d.notes;
    this.folders = d.folders;
    this.events = d.events;
    this.attachments = d.attachments;
  }

  /** Reads everything from the workspace folder. Runs at every launch, so changes made outside the app show up. */
  async init() {
    let adopted = false;
    this.#readOnly = false;
    this.error = '';
    try {
      const files = await this.#readDisk();
      const legacy = files.has('vega.json') ? '' : await invoke<string>('read_legacy');
      if (legacy.trim()) {
        // First launch since notes, dates and files moved into one folder per subject: bring the old data across.
        this.#install(parseData(legacy));
        this.#disk = files;
        adopted = this.adoptStrays(true);
        await this.#migrate();
      } else {
        const r = fromTree(files);
        this.#install(r.data);
        this.#disk = files;
        this.#diskDirs = r.dirs;
        this.#dirs = new Map(r.dirs);
        adopted = this.adoptStrays(true) || r.adopted;
      }
    } catch (e) {
      // Never overwrite what we couldn't understand.
      this.#readOnly = true;
      this.error = `Could not load data (changes won't be saved): ${e}`;
    }
    this.loaded = true;
    if (adopted) this.save();
    if (!this.#readOnly) void this.#moveImagesOut();
  }

  /**
   * Points the app at another workspace folder (an existing one, or an empty one to start fresh) and loads it,
   * settings included. Throws if the folder is not usable.
   */
  async useWorkspace(path: string) {
    if (!(await this.flush())) throw new Error(this.error || 'could not save first');
    await settingsSync.flush();
    await this.#serial(() => invoke('set_workspace_location', { path }));
    this.#undoStack = [];
    this.#imageUrls.clear();
    this.dismissToast();
    await this.init();
    await settingsSync.load(false);
  }

  /** Moves the single-file data into the workspace. The old file is kept aside, so nothing is lost if this stops halfway. */
  async #migrate() {
    this.#dirs = assignDirs(this.subjects, new Map());
    const items = this.attachments.filter((a) => a.kind === 'file').map((a) => ({ id: a.id, dir: this.#dirs.get(a.subjectId)!, name: a.name }));
    for (const [id, name] of await invoke<[string, string][]>('migrate_files', { items })) {
      const a = this.attachments.find((x) => x.id === id);
      if (a) a.name = name;
    }
    this.#dirty = true;
    if (!(await this.flush())) throw new Error(this.error || 'could not write the new folders');
    await invoke('finish_migration');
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

  // ---- Pictures in notes ----

  #imageUrls = new Map<string, string>();

  async #readImage(dir: string, name: string): Promise<Uint8Array | null> {
    try { return new Uint8Array(await this.#serial(() => invoke<ArrayBuffer>('read_image', { dir, name }))); } catch { return null; }
  }

  /** Stores a picture in a subject's images folder and returns the link a note keeps for it (`images/<name>`). */
  async saveImage(subjectId: string, bytes: Uint8Array, mime: string): Promise<string> {
    if (this.#readOnly) throw new Error("Vega couldn't read your data file, so changes are turned off to protect it.");
    return `images/${await this.#storeImage(this.#dirFor(subjectId), bytes, mime)}`;
  }
  /** Stores the bytes and returns the picture's file name. */
  async #storeImage(dir: string, bytes: Uint8Array, mime: string): Promise<string> {
    const name = await imageName(bytes, mime);
    // Header values are plain text; the folder name may not be.
    await this.#serial(() => invoke('save_image', bytes, { headers: { 'x-dir': encodeURIComponent(dir), 'x-name': name } }));
    return name;
  }

  /** An address the page can show for a note's picture link, or null if it is not one of ours or is missing. */
  async imageUrl(subjectId: string, src: string): Promise<string | null> {
    const name = IMAGE_SRC.exec(src)?.[1];
    if (!name) return null;
    const dir = this.#dirFor(subjectId);
    const key = `${dir}/${name}`;
    const known = this.#imageUrls.get(key);
    if (known) return known;
    const bytes = await this.#readImage(dir, name);
    if (!bytes) return null;
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: name.endsWith('.png') ? 'image/png' : name.endsWith('.gif') ? 'image/gif' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg' }));
    this.#imageUrls.set(key, url);
    return url;
  }

  /** Moves pictures stored inside note text (older notes) out into files. Returns whether any note changed. */
  async #externalizeNotes(notes: Note[], dirOf: (subjectId: string) => string | undefined): Promise<boolean> {
    let changed = false;
    for (const n of notes) {
      const dir = n.subjectId ? dirOf(n.subjectId) : undefined;
      if (!dir) continue;
      if (!dir || !n.body.includes('data:image/')) continue;
      const body = await externalize(n.body, (mime, bytes) => this.#storeImage(dir, bytes, mime));
      if (body !== n.body) { n.body = body; changed = true; }
    }
    return changed;
  }

  /** At launch: pictures kept inside note text move into the images folder. */
  async #moveImagesOut() {
    try {
      if (await this.#externalizeNotes(this.notes, (id) => this.#dirFor(id))) this.save();
    } catch { /* they stay in the text, and it is tried again next time */ }
    this.#schedulePrune(0);
  }

  #pruneTimer: ReturnType<typeof setTimeout> | undefined;
  /** Soon after the notes are saved, pictures that no note links to are put in the trash (see `images.rs`). */
  #schedulePrune(ms = 4000) {
    clearTimeout(this.#pruneTimer);
    this.#pruneTimer = setTimeout(() => void this.pruneImages(), ms);
  }
  /** Never runs on data that did not load, or while there are unsaved changes: only saved notes decide what is used. */
  async pruneImages() {
    if (!this.loaded || this.#readOnly || this.#dirty) return;
    const keep: Record<string, string[]> = {};
    for (const n of this.notes) {
      if (!n.subjectId) continue;
      const dir = this.#diskDirs.get(n.subjectId);
      if (dir) (keep[dir] ??= []).push(...imageNames(n.body));
    }
    try { await this.#serial(() => invoke('prune_images', { keep })); } catch { /* tried again after the next save */ }
  }

  /** The data for a backup: one file, so pictures are put back into the note text. */
  async #backupSnapshot(snap: Data = this.#snapshot()): Promise<Data> {
    const notes = await Promise.all(snap.notes.map(async (n) => {
      const dir = n.subjectId ? this.#dirFor(n.subjectId) : undefined;
      return dir && n.body.includes('](images/') ? { ...n, body: await inline(n.body, (name) => this.#readImage(dir, name)) } : n;
    }));
    return { ...snap, notes };
  }

  /** Queues a save shortly after the last change. */
  save() {
    this.adoptStrays();
    if (!this.loaded || this.#readOnly) return;
    this.#dirty = true;
    this.saveStatus = 'pending';
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), 300);
  }

  /** Writes any pending changes now. Safe to call anytime (e.g. on window close). Returns false if the save failed. */
  async flush(): Promise<boolean> {
    clearTimeout(this.#timer);
    if (!this.#dirty || this.#readOnly) return true;
    this.#dirty = false;
    this.saveStatus = 'saving';
    try {
      await this.#serial(async () => {
        const snap = this.#snapshot();
        const was = new Map([...this.#dirs, ...this.#diskDirs]);
        const dirs = assignDirs(snap.subjects, was);
        const renames = renamesFor(was, dirs);
        const next = toTree(snap, dirs);
        const { writes, deletes } = diffTree(applyRenames(this.#disk, renames), next);
        if (writes.length || deletes.length || renames.length) {
          // The index goes last, so a save that stops halfway never points at things that are not there.
          writes.sort(([a], [b]) => Number(a === 'vega.json') - Number(b === 'vega.json'));
          await invoke('write_workspace', {
            renames,
            changes: [...deletes.map((path) => ({ path, content: null })), ...writes.map(([path, content]) => ({ path, content }))]
          });
        }
        this.#disk = next;
        this.#diskDirs = dirs;
        this.#dirs = new Map(dirs);
      });
      this.error = '';
      if (!this.#dirty) this.saveStatus = 'saved'; // (edits made while writing are still waiting)
      this.#schedulePrune();
      return true;
    } catch (e) {
      this.#dirty = true;
      this.saveStatus = 'error';
      this.error = `Could not save: ${e}`;
      return false;
    }
  }

  /**
   * Looks at the workspace folder again and picks up changes made outside the app (a synced folder, another
   * editor). Pending edits are saved first. Resolves to what happened.
   */
  async refresh(): Promise<'same' | 'updated' | 'busy' | 'failed'> {
    if (this.#readOnly) return 'failed';
    if (!(await this.flush())) return 'failed';
    try {
      return await this.#serial(async () => {
        const files = await this.#readDisk();
        if (sameTree(files, this.#disk)) return 'same' as const;
        if (this.#dirty) return 'busy' as const; // edited while reading: those edits win, and will be saved
        const r = fromTree(files);
        this.#install(r.data);
        this.#disk = files;
        this.#diskDirs = r.dirs;
        this.#dirs = new Map(r.dirs);
        this.#undoStack = []; // they point at things that were just replaced
        this.dismissToast();
        if (this.adoptStrays(true) || r.adopted) this.save();
        return 'updated' as const;
      });
    } catch (e) {
      this.showToast(`Could not read the folder: ${e}`, undefined, 10000);
      return 'failed';
    }
  }

  // ---- Toasts and undo ----

  /** Shows a message. One with an action (Undo) also goes on the undo stack, so Ctrl+Z still reverses it after the message has gone. */
  showToast(message: string, action?: Toast['action'], ms = 6000) {
    clearTimeout(this.#toastTimer);
    if (action) this.pushUndo(action.run);
    this.toast = { id: ++this.#toastId, message, action };
    this.#toastTimer = setTimeout(() => (this.toast = null), ms);
  }
  dismissToast() {
    clearTimeout(this.#toastTimer);
    this.toast = null;
  }
  /** Reverses the most recent undoable change (a delete, a tick, an add, a move…), however long ago in this session. Returns whether anything ran. */
  undo(): boolean {
    const run = this.#undoStack.pop();
    if (!run) return false;
    this.dismissToast();
    run();
    this.showToast('Undone', undefined, 1500);
    return true;
  }
  #undoStack: (() => void)[] = [];
  /** Registers how to reverse a change; Ctrl+Z runs the most recent one. (Messages with an Undo button register themselves.) */
  pushUndo(run: () => void) {
    this.#undoStack.push(run);
    if (this.#undoStack.length > 50) this.#undoStack.shift();
  }

  // ---- Backup ----

  /** Replaces everything with `d`; the previous data is kept for undo. */
  #replaceAll(d: Data) {
    this.#install(d);
    this.save();
  }

  /** A one-time copy of the whole workspace (notes, settings, files, pictures) as a zip file, wherever the user puts it. */
  async backupWorkspace() {
    try {
      await this.flush();
      await settingsSync.flush();
      const path = await save({ title: 'Save a zip of the workspace', defaultPath: `vega-workspace-${ymd(new Date())}.zip`, filters: [{ name: 'Zip file', extensions: ['zip'] }] });
      if (!path) return;
      await this.#serial(() => invoke('backup_workspace', { path }));
      this.showToast('Workspace saved as a zip');
    } catch (e) {
      this.showToast(`Could not save the zip: ${e}`, undefined, 10000);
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
      const prev = this.#snapshot();
      await invoke('save_pre_import', { json: JSON.stringify(await this.#backupSnapshot(prev)) });
      // The files of a subject share one folder, so their names must not clash.
      uniqueAttachmentNames(incoming);
      const dirs = assignDirs(incoming.subjects, new Map([...this.#dirs, ...this.#diskDirs]));
      const items = incoming.attachments.filter((a) => a.kind === 'file').map((a) => ({ id: a.id, dir: dirs.get(a.subjectId)!, name: a.name }));
      let missing: string[] = [];
      if (items.length) missing = await this.#serial(() => invoke<string[]>('import_backup_files', { path, items }));
      this.#dirs = dirs;
      await this.#externalizeNotes(incoming.notes, (id) => dirs.get(id));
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
   * Deletes a subject. Its tasks, notes and folders are kept and move to Miscellaneous (or, with `withContents`, go with it);
   * its dates, files and links always go with it (files are moved to the trash, so Undo brings everything back).
   */
  removeSubject(id: string, withContents = false) {
    const index = this.subjects.findIndex((s) => s.id === id);
    if (index < 0 || id === MISC_ID) return;
    const removed = $state.snapshot(this.subjects[index]) as Subject;
    const tasks = this.tasks.filter((t) => t.subjectId === id).map((t) => t.id);
    const notes = this.notes.filter((n) => n.subjectId === id).map((n) => n.id);
    const folders = this.folders.filter((f) => f.subjectId === id).map((f) => f.id);
    const events = $state.snapshot(this.events.filter((e) => e.subjectId === id)) as SubjectEvent[];
    const attachments = $state.snapshot(this.attachments.filter((a) => a.subjectId === id)) as Attachment[];
    const dir = this.#dirFor(id);

    const gone = withContents ? ($state.snapshot({ tasks: this.tasks.filter((t) => t.subjectId === id), notes: this.notes.filter((n) => n.subjectId === id), folders: this.folders.filter((f) => f.subjectId === id) }) as { tasks: Task[]; notes: Note[]; folders: Folder[] }) : null;
    if (gone) {
      this.tasks = this.tasks.filter((t) => t.subjectId !== id);
      this.notes = this.notes.filter((n) => n.subjectId !== id);
      this.folders = this.folders.filter((f) => f.subjectId !== id);
    } else {
      for (const t of this.tasks) if (t.subjectId === id) t.subjectId = null;
      for (const n of this.notes) if (n.subjectId === id) n.subjectId = null;
      for (const f of this.folders) if (f.subjectId === id) f.subjectId = null;
    }
    this.events = this.events.filter((e) => e.subjectId !== id);
    this.attachments = this.attachments.filter((a) => a.subjectId !== id);
    this.subjects = this.subjects.filter((s) => s.id !== id);
    for (const a of attachments) if (a.kind === 'file') this.#fileCall('trash_file', dir, a.name);
    this.save();

    this.showToast(`Subject “${removed.name}” deleted`, {
      label: 'Undo',
      run: () => {
        this.subjects.splice(Math.min(index, this.subjects.length), 0, removed);
        if (gone) { this.tasks.push(...gone.tasks); this.notes.push(...gone.notes); this.folders.push(...gone.folders); }
        for (const t of this.tasks) if (tasks.includes(t.id) && t.subjectId === MISC_ID) t.subjectId = removed.id;
        for (const n of this.notes) if (notes.includes(n.id) && n.subjectId === MISC_ID) n.subjectId = removed.id;
        for (const f of this.folders) if (folders.includes(f.id) && f.subjectId === MISC_ID) f.subjectId = removed.id;
        this.events.push(...events);
        this.attachments.push(...attachments);
        for (const a of attachments) if (a.kind === 'file') this.#fileCall('restore_file', dir, a.name);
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

  /** Adds events and tasks read from a calendar file to a subject, as one step that Undo reverses. */
  addImported(subjectId: string, events: IcsEvent[], tasks: IcsTask[]) {
    const evs: SubjectEvent[] = events.map((e) => ({ ...e, id: uid(), subjectId, repeat: e.repeat ? { ...e.repeat } : null }));
    const tks: Task[] = tasks.map((t) => ({ ...t, id: uid(), subjectId, created: Date.now() }));
    this.events.push(...evs);
    this.tasks.unshift(...tks);
    this.save();
    const gone = new Set([...evs, ...tks].map((x) => x.id));
    this.showToast(`Imported ${evs.length} dates and ${tks.length} tasks`, { label: 'Undo', run: () => { this.events = this.events.filter((e) => !gone.has(e.id)); this.tasks = this.tasks.filter((t) => !gone.has(t.id)); this.save(); } });
  }
  /** Every calendar-file id already in the workspace (see `uid` on dates and tasks). */
  get importedUids(): Set<string> {
    return new Set([...this.events, ...this.tasks].map((x) => x.uid).filter((u): u is string => !!u));
  }

  // ---- Files and links ----

  /** Fire-and-forget call to the file commands; failures are reported but never block the UI. */
  #fileCall(cmd: 'trash_file' | 'restore_file', dir: string, name: string) {
    this.#serial(() => invoke(cmd, { dir, name })).catch((e) => this.showToast(`Could not update a file: ${e}`, undefined, 8000));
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
        const info = await this.#serial(() => invoke<{ name: string; size: number }>('add_file', { dir: this.#dirFor(subjectId), source }));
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
      if (a.kind === 'file') await this.#serial(() => invoke('open_file', { dir: this.#dirFor(a.subjectId), name: a.name }));
      else await invoke('open_link', { url: a.url });
    } catch (e) {
      this.showToast(String(e), undefined, 8000);
    }
  }

  /** Shows a subject's folder in the file manager. */
  async openSubjectFolder(subjectId: string) {
    try {
      await this.#serial(() => invoke('open_subject_folder', { dir: this.#dirFor(subjectId) }));
    } catch (e) {
      this.showToast(String(e), undefined, 8000);
    }
  }

  removeAttachment(id: string) {
    const index = this.attachments.findIndex((a) => a.id === id);
    if (index < 0) return;
    const removed = $state.snapshot(this.attachments[index]) as Attachment;
    const dir = this.#dirFor(removed.subjectId);
    this.attachments.splice(index, 1);
    if (removed.kind === 'file') this.#fileCall('trash_file', dir, removed.name);
    this.save();
    this.showToast(removed.kind === 'file' ? 'File removed' : 'Link removed', {
      label: 'Undo',
      run: () => {
        this.attachments.splice(Math.min(index, this.attachments.length), 0, removed);
        if (removed.kind === 'file') this.#fileCall('restore_file', dir, removed.name);
        this.save();
      }
    });
  }

  addTask(title: string, due: string | null, subjectId: string | null = null, description = '', repeat: Repeat | null = null, steps?: Step[], dueTime: string | null = null): string {
    // A repeating task needs a due date to repeat from.
    if (steps) repeat = null; // a project is done once, in steps
    const first = due ?? (repeat ? firstOccurrence(repeat, ymd(new Date())) : null);
    const id = uid();
    this.tasks.unshift({ id, title, due: first, done: false, created: Date.now(), subjectId, description, repeat: repeat ? { ...repeat } : null, ...(due && dueTime && { dueTime }), ...(steps && { steps: steps.map((x) => ({ ...x })) }) });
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
    const was = { step: s.done, task: t.done };
    this.#flipStep(t, s);
    this.pushUndo(() => { s.done = was.step; t.done = was.task; this.save(); });
  }
  #flipStep(t: Task, s: Step) {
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
    this.respread(t);
    this.save();
  }
  removeStep(t: Task, id: string) {
    t.steps = (t.steps ?? []).filter((x) => x.id !== id);
    if (t.steps.length && t.steps.every((x) => x.done)) t.done = true;
    this.respread(t);
    this.save();
  }
  /** Spreads dates over the steps that have none (or had one spread for them), from today to the deadline; dates set by hand stay. Call after steps or the deadline change. */
  respread(t: Task) {
    if (t.steps && t.due) spreadSteps(t.steps, ymd(new Date()), t.due);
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
    const shown = this.#toastId;
    this.#flipTask(t);
    if (this.#toastId === shown) this.pushUndo(() => this.#flipTask(t)); // (a repeat's message already has its own Undo)
  }
  #flipTask(t: Task) {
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
      this.showToast(`That was the last one: the repeat ends ${formatDue(t.repeat!.until)}`, { label: 'Undo', run: () => this.#flipTask(t) });
      return;
    }
    const next: Task = {
      id: uid(), title: t.title, description: t.description, subjectId: t.subjectId,
      repeat: $state.snapshot(t.repeat) as Repeat, due, done: false, created: Date.now(), ...(t.dueTime && { dueTime: t.dueTime })
    };
    this.tasks.unshift(next);
    t.nextId = next.id;
    this.showToast(`Repeats: next one is due ${formatDue(due)}`, { label: 'Undo', run: () => this.#flipTask(t) });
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
  /** A note's text or title changed. */
  touchNote(n: Note) {
    n.updated = Date.now();
    if (this.saveNotesAtOnce) this.save();
    else if (this.loaded && !this.#readOnly) { this.#dirty = true; this.saveStatus = 'pending'; }
  }
  /** Set from the Saving setting: note edits are saved after a short pause (otherwise on close and at an interval). */
  saveNotesAtOnce = true;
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
