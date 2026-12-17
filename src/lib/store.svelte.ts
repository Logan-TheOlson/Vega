import { invoke } from '@tauri-apps/api/core';
import { folderContents, moveFolder, moveNote, type Target } from './folders';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { moveBefore } from './reorder';
import { spreadSteps } from './project';
import { applyScope, endAfterStart, type Draft, type Scope } from './eventedit';
import { uniqueAttachmentNames } from './workspace';
import type { IcsEvent, IcsTask } from './ics';
import { settingsSync } from './settingsSync.svelte';
import { history, take } from './undo.svelte';
import { picturesInUse } from './images';
import { Pictures } from './pictures';
import { clock } from './clock.svelte';
import { Workspace } from './workspace.svelte';
import { CURRENT_VERSION, SUBJECT_COLORS, firstOccurrence, formatDue, nextOccurrence, parseData, ymd, type Attachment, type Data, type Folder, type Note, type Repeat, type Step, type Subject, type SubjectEvent, type Task } from './model';

export { ymd };
export type { Attachment, Folder, Note, Step, Subject, SubjectEvent, Task };

const uid = () => crypto.randomUUID();
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The subject that holds everything not filed under another one. It can't be deleted. */
export const MISC_ID = 'misc';

class Store {
  subjects = $state<Subject[]>([]);
  tasks = $state<Task[]>([]);
  notes = $state<Note[]>([]);
  folders = $state<Folder[]>([]);
  events = $state<SubjectEvent[]>([]);
  attachments = $state<Attachment[]>([]);
  /** The workspace folder and the app's data kept in step (reading, saving, folder names). */
  readonly workspace = new Workspace({
    snapshot: () => this.#snapshot(),
    subjects: () => this.subjects,
    install: (d, adopted) => {
      this.#install(d);
      history.clear(); // anything to undo pointed at what was just replaced
      return this.adoptStrays(true) || adopted;
    },
    onSaved: () => { this.#schedulePrune(); this.#savedListeners.forEach((f) => f()); },
    notify: (message, ms) => history.notify(message, ms)
  });

  #savedListeners: (() => void)[] = [];
  /** Calls `fn` each time the workspace folder was written. */
  onSaved(fn: () => void) { this.#savedListeners.push(fn); return () => { this.#savedListeners = this.#savedListeners.filter((f) => f !== fn); }; }

  #install(d: Data) {
    this.subjects = d.subjects;
    this.tasks = d.tasks;
    this.notes = d.notes;
    this.folders = d.folders;
    this.events = d.events;
    this.attachments = d.attachments;
  }

  /** Reads everything from the workspace folder (see `Workspace.init`), then tidies up what only the Store knows about. */
  async init() {
    await this.workspace.init();
    if (this.workspace.writable) void this.#moveImagesOut();
    this.#opened();
  }

  #opened: () => void = () => {};
  /** Resolves once the workspace has loaded for the first time (modules that read the notes wait for it). */
  readonly whenReady = new Promise<void>((ok) => { this.#opened = ok; });

  /**
   * Points the app at another workspace folder (an existing one, or an empty one to start fresh) and loads it,
   * settings included. Throws if the folder is not usable.
   */
  async useWorkspace(path: string) {
    if (!(await this.workspace.flush())) throw new Error(this.workspace.error || 'could not save first');
    await settingsSync.flush();
    await this.workspace.setLocation(path);
    history.clear();
    this.pictures.clear();
    await this.init();
    await settingsSync.load(false);
  }

  /** Saves everything pending to the workspace folder, so something that reads the folder sees it. Throws if it cannot. */
  async flushToDisk() {
    if (!(await this.workspace.flush())) throw new Error(this.workspace.error || 'could not save first');
    await settingsSync.flush();
  }

  /** Reads the workspace folder again, after something else (a cloud sync) changed files in it. */
  async reloadFromDisk() {
    await this.flushToDisk(); // (anything typed meanwhile is saved first; only changed files are written)
    history.clear();
    this.pictures.clear();
    await this.init();
    await settingsSync.load(false);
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

  /** The pictures in notes. Which folders exist, and when to prune, are decided here. */
  readonly pictures = new Pictures({
    serial: (fn) => this.workspace.serial(fn),
    dirOf: (subjectId) => this.workspace.dirFor(subjectId),
    writable: () => this.workspace.writable
  });

  /** At launch: pictures kept inside note text move into the images folder. */
  async #moveImagesOut() {
    try {
      if (await this.pictures.externalize(this.notes, (id) => this.workspace.dirFor(id))) this.save();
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
    if (!this.workspace.settled) return;
    const keep = picturesInUse(this.notes, (id) => this.workspace.diskDirFor(id));
    try { await this.pictures.prune(keep); } catch { /* tried again after the next save */ }
  }

  /** The data for a backup: one file, so pictures are put back into the note text. */
  async #backupSnapshot(snap: Data = this.#snapshot()): Promise<Data> {
    return { ...snap, notes: await this.pictures.inlineNotes(snap.notes) };
  }

  /** Queues a save shortly after the last change. */
  save() {
    this.adoptStrays();
    this.workspace.changed();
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
      await this.workspace.flush();
      await settingsSync.flush();
      const path = await save({ title: 'Save a zip of the workspace', defaultPath: `vega-workspace-${clock.today}.zip`, filters: [{ name: 'Zip file', extensions: ['zip'] }] });
      if (!path) return;
      await this.workspace.serial(() => invoke('backup_workspace', { path }));
      history.notify('Workspace saved as a zip');
    } catch (e) {
      history.notify(`Could not save the zip: ${e}`, 10000);
    }
  }

  async importBackup() {
    if (!this.workspace.writable) {
      history.notify("Vega couldn't read your data file, so importing is turned off to protect it.", 10000);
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
      await this.workspace.flush();
      const prev = this.#snapshot();
      await invoke('save_pre_import', { json: JSON.stringify(await this.#backupSnapshot(prev)) });
      // The files of a subject share one folder, so their names must not clash.
      uniqueAttachmentNames(incoming);
      const dirs = this.workspace.planDirs(incoming.subjects);
      const items = incoming.attachments.filter((a) => a.kind === 'file').map((a) => ({ id: a.id, dir: dirs.get(a.subjectId)!, name: a.name }));
      let missing: string[] = [];
      if (items.length) missing = await this.workspace.serial(() => invoke<string[]>('import_backup_files', { path, items }));
      this.workspace.adoptDirs(dirs);
      await this.pictures.externalize(incoming.notes, (id) => dirs.get(id));
      // Files that came with neither the backup nor this computer can't be opened, so their entries are dropped.
      if (missing.length) incoming.attachments = incoming.attachments.filter((a) => !missing.includes(a.id));
      this.#replaceAll(incoming);
      const lost = missing.length ? `; ${plural(missing.length, 'file')} not found beside the backup, so left out` : '';
      history.record(() => this.#replaceAll(prev), `Backup imported (${summary})${lost}`, 10000);
    } catch (e) {
      history.notify(`Could not import backup: ${e}`, 10000);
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
    history.record(() => {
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
    const subject = this.subjects.find((s) => s.id === id);
    if (!subject || id === MISC_ID) return;
    const tasks = this.tasks.filter((t) => t.subjectId === id).map((t) => t.id);
    const notes = this.notes.filter((n) => n.subjectId === id).map((n) => n.id);
    const folders = this.folders.filter((f) => f.subjectId === id).map((f) => f.id);
    const dir = this.workspace.dirFor(id);
    const inSubject = (x: { subjectId: string | null }) => x.subjectId === id;

    const contents = withContents ? [take(() => this.tasks, inSubject), take(() => this.notes, inSubject), take(() => this.folders, inSubject)] : [];
    if (!withContents) {
      for (const t of this.tasks) if (inSubject(t)) t.subjectId = null;
      for (const n of this.notes) if (inSubject(n)) n.subjectId = null;
      for (const f of this.folders) if (inSubject(f)) f.subjectId = null;
    }
    const events = take(() => this.events, inSubject);
    const attachments = take(() => this.attachments, inSubject);
    const files = attachments.items.filter((a) => a.kind === 'file');
    const goneSubject = take(() => this.subjects, (s) => s.id === id);
    for (const a of files) this.#fileCall('trash_file', dir, a.name);
    this.save();

    history.record(() => {
      goneSubject.restore();
      for (const c of contents) c.restore();
      for (const t of this.tasks) if (tasks.includes(t.id) && t.subjectId === MISC_ID) t.subjectId = id;
      for (const n of this.notes) if (notes.includes(n.id) && n.subjectId === MISC_ID) n.subjectId = id;
      for (const f of this.folders) if (folders.includes(f.id) && f.subjectId === MISC_ID) f.subjectId = id;
      events.restore();
      attachments.restore();
      for (const a of files) this.#fileCall('restore_file', dir, a.name);
      this.save();
    }, `Subject “${subject.name}” deleted`);
  }

  // ---- Dates / events ----

  addEvent(subjectId: string, title: string, date: string, time: string | null = null, repeat: Repeat | null = null, endTime: string | null = null, description = '', color: string | null = null): string {
    const e: SubjectEvent = { id: uid(), subjectId, title, date, time, ...(endAfterStart(time, endTime) && { endTime: endTime! }), ...(description.trim() && { description }), ...(color && { color }), repeat: repeat ? { ...repeat } : null };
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
    history.record(() => {
      this.events = this.events.filter((e) => !created.includes(e.id));
      const now = this.events.findIndex((e) => e.id === id);
      if (old && now >= 0) this.events[now] = old;
      else if (old) this.events.splice(Math.min(at, this.events.length), 0, old);
      this.save();
    });
  }
  /**
   * Changes fields of a date. A date needs a day; its end must come after its start (clearing the start drops the end);
   * a blank description or color is taken away, and a blank title becomes "Untitled".
   */
  updateDate(id: string, patch: { title?: string; date?: string; time?: string | null; endTime?: string | null; repeat?: Repeat | null; description?: string; color?: string | null }) {
    const e = this.events.find((x) => x.id === id);
    if (!e) return;
    if (patch.title !== undefined) e.title = patch.title;
    if (patch.date) e.date = patch.date;
    if (patch.time !== undefined) e.time = patch.time;
    if (patch.repeat !== undefined) e.repeat = patch.repeat;
    if (patch.description !== undefined) { if (patch.description.trim()) e.description = patch.description; else delete e.description; }
    if (patch.color !== undefined) { if (patch.color) e.color = patch.color; else delete e.color; }
    const end = endAfterStart(e.time, patch.endTime === undefined ? e.endTime : patch.endTime);
    if (end) e.endTime = end; else delete e.endTime;
    this.save();
  }
  /** Moves a one-off date to another day and/or time, or changes its end (null takes the end away). Undo puts it back. */
  moveDate(id: string, to: { date?: string; time?: string | null; endTime?: string | null }) {
    const ev = this.events.find((e) => e.id === id);
    if (!ev) return;
    const old = { date: ev.date, time: ev.time, endTime: ev.endTime };
    const put = (v: typeof old) => {
      const cur = this.events.find((e) => e.id === id);
      if (!cur) return;
      cur.date = v.date; cur.time = v.time;
      if (v.endTime) cur.endTime = v.endTime; else delete cur.endTime;
      this.save();
    };
    const next = { ...old, ...to };
    put({ ...next, endTime: endAfterStart(next.time, to.endTime === undefined ? old.endTime : to.endTime) ?? undefined });
    history.record(() => put(old));
  }
  removeEvent(id: string) {
    const gone = take(() => this.events, (e) => e.id === id);
    if (!gone.items.length) return;
    this.save();
    history.record(() => { gone.restore(); this.save(); }, 'Date deleted');
  }

  /** Adds events and tasks read from a calendar file to a subject, as one step that Undo reverses. */
  addImported(subjectId: string, events: IcsEvent[], tasks: IcsTask[]) {
    const evs: SubjectEvent[] = events.map((e) => ({ ...e, id: uid(), subjectId, repeat: e.repeat ? { ...e.repeat } : null }));
    const tks: Task[] = tasks.map((t) => ({ ...t, id: uid(), subjectId, created: Date.now() }));
    this.events.push(...evs);
    this.tasks.unshift(...tks);
    this.save();
    const gone = new Set([...evs, ...tks].map((x) => x.id));
    history.record(() => { this.events = this.events.filter((e) => !gone.has(e.id)); this.tasks = this.tasks.filter((t) => !gone.has(t.id)); this.save(); }, `Imported ${evs.length} dates and ${tks.length} tasks`);
  }
  /** Every calendar-file id already in the workspace (see `uid` on dates and tasks). */
  get importedUids(): Set<string> {
    return new Set([...this.events, ...this.tasks].map((x) => x.uid).filter((u): u is string => !!u));
  }

  // ---- Files and links ----

  /** Fire-and-forget call to the file commands; failures are reported but never block the UI. */
  #fileCall(cmd: 'trash_file' | 'restore_file', dir: string, name: string) {
    this.workspace.serial(() => invoke(cmd, { dir, name })).catch((e) => history.notify(`Could not update a file: ${e}`, 8000));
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
        const info = await this.workspace.serial(() => invoke<{ name: string; size: number }>('add_file', { dir: this.workspace.dirFor(subjectId), source }));
        this.attachments.push({ id, subjectId, kind: 'file', name: info.name, size: info.size, added: Date.now() });
        added++;
      } catch (e) {
        failures.push(`${source.split(/[\\/]/).pop()}: ${e}`);
      }
    }
    if (added) this.save();
    if (failures.length) history.notify(`Could not add ${plural(failures.length, 'file')}. ${failures[0]}`, 10000);
    else if (added) history.notify(`${plural(added, 'file')} added`);
  }

  /** Opens the system file picker and attaches whatever was chosen. */
  async pickFiles(subjectId: string) {
    try {
      const picked = await open({ title: 'Add files', multiple: true, directory: false });
      if (!picked) return;
      await this.addFiles(subjectId, Array.isArray(picked) ? picked : [picked]);
    } catch (e) {
      history.notify(`Could not add files: ${e}`, 10000);
    }
  }

  async openAttachment(a: Attachment) {
    try {
      if (a.kind === 'file') await this.workspace.serial(() => invoke('open_file', { dir: this.workspace.dirFor(a.subjectId), name: a.name }));
      else await invoke('open_link', { url: a.url });
    } catch (e) {
      history.notify(String(e), 8000);
    }
  }

  /** Shows a subject's folder in the file manager. */
  async openSubjectFolder(subjectId: string) {
    try {
      await this.workspace.serial(() => invoke('open_subject_folder', { dir: this.workspace.dirFor(subjectId) }));
    } catch (e) {
      history.notify(String(e), 8000);
    }
  }

  removeAttachment(id: string) {
    const found = this.attachments.find((a) => a.id === id);
    if (!found) return;
    const dir = this.workspace.dirFor(found.subjectId);
    const gone = take(() => this.attachments, (a) => a.id === id);
    const removed = gone.items[0];
    if (removed.kind === 'file') this.#fileCall('trash_file', dir, removed.name);
    this.save();
    history.record(() => {
      gone.restore();
      if (removed.kind === 'file') this.#fileCall('restore_file', dir, removed.name);
      this.save();
    }, removed.kind === 'file' ? 'File removed' : 'Link removed');
  }

  addTask(title: string, due: string | null, subjectId: string | null = null, description = '', repeat: Repeat | null = null, steps?: Step[], dueTime: string | null = null): string {
    // A repeating task needs a due date to repeat from.
    if (steps) repeat = null; // a project is done once, in steps
    const first = due ?? (repeat ? firstOccurrence(repeat, clock.today) : null);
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
    history.record(() => { s.done = was.step; t.done = was.task; this.save(); });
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
    if (t.steps && t.due) spreadSteps(t.steps, clock.today, t.due);
  }
  /** Turns a task into a project (no steps yet), or a project back into a plain task. */
  setProject(t: Task, on: boolean) {
    if (on) { t.steps ??= []; t.repeat = null; } else delete t.steps;
    this.save();
  }
  /**
   * Changes fields of a task. Taking away its due day takes away its time and spreads a project's steps again;
   * a repeat with no due day starts from its first occurrence on or after today.
   */
  updateTask(id: string, patch: { title?: string; subjectId?: string | null; description?: string; due?: string | null; dueTime?: string | null; repeat?: Repeat | null }) {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) return;
    if (patch.title !== undefined) t.title = patch.title;
    if (patch.subjectId !== undefined) t.subjectId = patch.subjectId;
    if (patch.description !== undefined) t.description = patch.description;
    if (patch.repeat !== undefined) { t.repeat = patch.repeat; if (t.repeat && !t.due && patch.due === undefined) t.due = firstOccurrence(t.repeat, clock.today); }
    if (patch.due !== undefined) { t.due = patch.due; if (!patch.due) delete t.dueTime; this.respread(t); }
    if (patch.dueTime !== undefined && t.due) { if (patch.dueTime) t.dueTime = patch.dueTime; else delete t.dueTime; }
    this.save();
  }
  /** Call after editing a project's steps in place (adding, ticking and removing have their own methods). */
  touchTask() { this.save(); }
  /**
   * Gives a task, or one of a project's steps, another due day. A project's steps are spread again over its new
   * deadline; a step moved by hand is kept where it was put. Undo restores the dates it changed.
   */
  setDue(taskId: string, stepId: string | null, date: string) {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task || (stepId && !task.steps?.some((x) => x.id === stepId))) return;
    const dates = () => ({ due: task.due, steps: (task.steps ?? []).map((x) => ({ id: x.id, due: x.due, auto: x.auto })) });
    const old = dates();
    if (stepId) {
      const step = task.steps!.find((x) => x.id === stepId)!;
      step.due = date;
      delete step.auto; // a date set by hand is never spread over again
    } else {
      task.due = date;
      this.respread(task);
    }
    this.save();
    history.record(() => {
      const t = this.tasks.find((x) => x.id === taskId);
      if (!t) return;
      t.due = old.due;
      for (const o of old.steps) {
        const x = t.steps?.find((y) => y.id === o.id);
        if (!x) continue;
        x.due = o.due;
        if (o.auto) x.auto = true; else delete x.auto;
      }
      this.save();
    });
  }
  /** Ticks a task, or one of a project's steps, by its id. Does nothing if it is gone. */
  tick(taskId: string, stepId: string | null) {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;
    if (!stepId) return this.toggleTask(task);
    const step = task.steps?.find((x) => x.id === stepId);
    if (step) this.toggleStep(task, step);
  }
  /**
   * Ticks a task on or off. Completing a repeating task creates its next occurrence; un-ticking it
   * removes that occurrence again (unless it has already been completed itself).
   */
  toggleTask(t: Task) {
    history.record(this.#undoFlip(t), this.#flipTask(t));
  }
  /** Reverses a tick. If that itself ticks a repeating task, it is a change of its own, so it too can be undone. */
  #undoFlip(t: Task) {
    return () => {
      const notice = this.#flipTask(t);
      if (notice) history.record(this.#undoFlip(t), notice);
    };
  }
  /** Flips a task, and says what that did to a repeat, if anything. */
  #flipTask(t: Task): string | undefined {
    t.done = !t.done;
    const notice = t.done && t.repeat ? this.#spawnNext(t) : undefined;
    if (!t.done && t.nextId) this.#dropSpawned(t);
    this.save();
    return notice;
  }
  #spawnNext(t: Task): string | undefined {
    if (t.nextId && this.tasks.some((x) => x.id === t.nextId && !x.done)) return; // already scheduled
    const due = nextOccurrence(t.repeat!, t.due, clock.today);
    if (t.repeat!.until && due > t.repeat!.until) {
      // The series has reached its end date: this was the last occurrence.
      return `That was the last one: the repeat ends ${formatDue(t.repeat!.until)}`;
    }
    const next: Task = {
      id: uid(), title: t.title, description: t.description, subjectId: t.subjectId,
      repeat: $state.snapshot(t.repeat) as Repeat, due, done: false, created: Date.now(), ...(t.dueTime && { dueTime: t.dueTime })
    };
    this.tasks.unshift(next);
    t.nextId = next.id;
    return `Repeats: next one is due ${formatDue(due)}`;
  }
  #dropSpawned(t: Task) {
    const id = t.nextId;
    t.nextId = null;
    if (id && this.tasks.some((x) => x.id === id && !x.done)) this.tasks = this.tasks.filter((x) => x.id !== id);
  }
  removeTask(id: string) {
    const gone = take(() => this.tasks, (t) => t.id === id);
    if (!gone.items.length) return;
    this.save();
    history.record(() => { gone.restore(); this.save(); }, 'Task deleted');
  }
  clearDone() {
    const gone = take(() => this.tasks, (t) => t.done);
    if (!gone.items.length) return;
    this.save();
    history.record(() => { gone.restore(); this.save(); }, `${plural(gone.items.length, 'completed task')} cleared`);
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
    else this.workspace.changed({ soon: false });
  }
  /** Set from the Saving setting: note edits are saved after a short pause (otherwise on close and at an interval). */
  saveNotesAtOnce = true;
  removeNote(id: string) {
    const gone = take(() => this.notes, (n) => n.id === id);
    if (!gone.items.length) return;
    this.save();
    history.record(() => { gone.restore(); this.save(); }, 'Note deleted');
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
    const folderIds = new Set(folders.map((f) => f.id));
    const noteIds = new Set(notes.map((n) => n.id));
    const name = this.folder(id)!.name;
    const goneFolders = take(() => this.folders, (f) => folderIds.has(f.id));
    const goneNotes = take(() => this.notes, (n) => noteIds.has(n.id));
    this.save();
    const what = notes.length ? ` and ${plural(notes.length, 'note')}` : '';
    history.record(() => { goneFolders.restore(); goneNotes.restore(); this.save(); }, `Folder “${name}”${what} deleted`);
  }
}

export const store = new Store();
