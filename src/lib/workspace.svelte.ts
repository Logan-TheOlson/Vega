import { parseData, type Data, type Subject } from './model';
import { applyRenames, assignDirs, diffTree, fromTree, owned, renamesFor, sameTree, toTree, type Files } from './workspace';
import { tauriWorkspaceDisk, type WorkspaceDisk } from './workspacedisk';

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error';
/** What `refresh` found: nothing new, new data taken in, edits made meanwhile kept instead, or it could not look. */
export type RefreshResult = 'same' | 'updated' | 'busy' | 'failed';

export type WorkspaceDeps = {
  /** A plain copy of everything, in the saved shape. */
  snapshot: () => Data;
  /** The subjects as they are now (read often, so cheaper than a snapshot). */
  subjects: () => Subject[];
  /**
   * Takes in data that was just read, replacing what the app has. `adopted` says the reading already changed it (so it
   * must be saved). Returns true if the app changed it further, which also means it must be saved.
   */
  install: (data: Data, adopted: boolean) => boolean;
  /** Called after every successful write. */
  onSaved?: () => void;
  /** Says something to the user that is not a failure of saving (such as a folder that could not be read again). */
  notify?: (message: string, ms: number) => void;
  disk?: WorkspaceDisk;
};

const SAVE_DELAY = 300;

/**
 * The workspace folder and the app's data kept in step: reads it at launch and on request, writes changes (only what
 * changed, the index last), and keeps one folder name per subject. It never touches the app's collections itself:
 * data goes in through `install` and out through `snapshot`. A folder it could not understand makes it read-only,
 * and it never writes over what it did not read.
 */
export class Workspace {
  /** Where saving stands, for the note's "Saving…" / "Saved" label. */
  status = $state<SaveStatus>('saved');
  error = $state('');
  /** Whether the first read has finished (successfully or not). */
  loaded = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #dirty = false;
  #readOnly = false;
  /** The text on disk as last read or written, keyed by path. */
  #files: Files = new Map();
  /** The folder of each subject that exists on disk. */
  #diskDirs = new Map<string, string>();
  /** Folders chosen for subjects not on disk yet (files can be added to them before they are saved). */
  #dirs = new Map<string, string>();
  #io: Promise<unknown> = Promise.resolve();
  #disk: WorkspaceDisk;

  constructor(private d: WorkspaceDeps) { this.#disk = d.disk ?? tauriWorkspaceDisk; }

  /** Whether changes can be saved (not while the data could not be read). */
  get writable() { return !this.#readOnly; }
  /** Loaded, writable and nothing waiting to be saved: what is on disk is what the app has. */
  get settled() { return this.loaded && !this.#readOnly && !this.#dirty; }

  /** Runs disk work one piece at a time, so a save, a refresh and a file copy never overlap. */
  serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.#io.then(fn, fn);
    this.#io = run.catch(() => {});
    return run;
  }

  // ---- Folders ----

  /** The folder a subject's files live in (one is chosen if it has none yet). */
  dirFor(subjectId: string): string {
    const d = this.#diskDirs.get(subjectId);
    if (d) return d;
    this.#dirs = assignDirs(this.d.subjects(), this.#dirs);
    return this.#dirs.get(subjectId)!;
  }
  /** The folder a subject has on disk, if it has one yet. */
  diskDirFor(subjectId: string): string | undefined { return this.#diskDirs.get(subjectId); }
  /** The folders other subjects would get, keeping the ones already chosen (for data that is about to be taken in). */
  planDirs(subjects: Subject[]): Map<string, string> { return assignDirs(subjects, new Map([...this.#dirs, ...this.#diskDirs])); }
  adoptDirs(dirs: Map<string, string>) { this.#dirs = dirs; }

  // ---- Reading ----

  async #read(): Promise<Files> {
    return new Map((await this.#disk.read()).filter((e) => owned(e.path)).map((e) => [e.path, e.content]));
  }

  /** Reads everything from the workspace folder. Runs at every launch, so changes made outside the app show up. */
  async init() {
    let adopted = false;
    this.#readOnly = false;
    this.error = '';
    try {
      const files = await this.#read();
      const legacy = files.has('vega.json') ? '' : await this.#disk.readLegacy();
      if (legacy.trim()) {
        // First launch since notes, dates and files moved into one folder per subject: bring the old data across.
        adopted = this.d.install(parseData(legacy), false);
        this.#files = files;
        await this.#migrate();
      } else {
        const r = fromTree(files);
        adopted = this.d.install(r.data, r.adopted);
        this.#files = files;
        this.#diskDirs = r.dirs;
        this.#dirs = new Map(r.dirs);
      }
    } catch (e) {
      // Never overwrite what we couldn't understand.
      this.#readOnly = true;
      this.error = `Could not load data (changes won't be saved): ${e}`;
    }
    this.loaded = true;
    if (adopted) this.changed();
  }

  /** Moves the single-file data into the workspace. The old file is kept aside, so nothing is lost if this stops halfway. */
  async #migrate() {
    const snap = this.d.snapshot();
    this.#dirs = assignDirs(snap.subjects, new Map());
    const items = snap.attachments.filter((a) => a.kind === 'file').map((a) => ({ id: a.id, dir: this.#dirs.get(a.subjectId)!, name: a.name }));
    const moved = await this.#disk.migrateFiles(items);
    if (moved.length) {
      for (const [id, name] of moved) { const a = snap.attachments.find((x) => x.id === id); if (a) a.name = name; }
      this.d.install(snap, false);
    }
    this.#dirty = true;
    if (!(await this.flush())) throw new Error(this.error || 'could not write the new folders');
    await this.#disk.finishMigration();
  }

  /**
   * Looks at the workspace folder again and picks up changes made outside the app (a synced folder, another
   * editor). Pending edits are saved first.
   */
  async refresh(): Promise<RefreshResult> {
    if (this.#readOnly) return 'failed';
    if (!(await this.flush())) return 'failed';
    try {
      return await this.serial(async () => {
        const files = await this.#read();
        if (sameTree(files, this.#files)) return 'same' as const;
        if (this.#dirty) return 'busy' as const; // edited while reading: those edits win, and will be saved
        const r = fromTree(files);
        const more = this.d.install(r.data, r.adopted);
        this.#files = files;
        this.#diskDirs = r.dirs;
        this.#dirs = new Map(r.dirs);
        if (more) this.changed();
        return 'updated' as const;
      });
    } catch (e) {
      this.d.notify?.(`Could not read the folder: ${e}`, 10000);
      return 'failed';
    }
  }

  /** Points the app at another workspace folder. The app must then call `init` to read it. */
  setLocation(path: string) { return this.serial(() => this.#disk.setLocation(path)); }

  // ---- Writing ----

  /**
   * Something changed. By default it is saved after a short pause; with `soon: false` it only waits, to be written by
   * the next `flush` (on close, at an interval, or when something else asks).
   */
  changed({ soon = true }: { soon?: boolean } = {}) {
    if (!this.loaded || this.#readOnly) return;
    this.#dirty = true;
    this.status = 'pending';
    if (!soon) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), SAVE_DELAY);
  }

  /** Writes any pending changes now. Safe to call anytime (e.g. on window close). Returns false if the save failed. */
  async flush(): Promise<boolean> {
    clearTimeout(this.#timer);
    if (!this.#dirty || this.#readOnly) return true;
    this.#dirty = false;
    this.status = 'saving';
    try {
      await this.serial(async () => {
        const snap = this.d.snapshot();
        const was = new Map([...this.#dirs, ...this.#diskDirs]);
        const dirs = assignDirs(snap.subjects, was);
        const renames = renamesFor(was, dirs);
        const next = toTree(snap, dirs);
        const { writes, deletes } = diffTree(applyRenames(this.#files, renames), next);
        if (writes.length || deletes.length || renames.length) {
          // The index goes last, so a save that stops halfway never points at things that are not there.
          writes.sort(([a], [b]) => Number(a === 'vega.json') - Number(b === 'vega.json'));
          await this.#disk.write(renames, [...deletes.map((path) => ({ path, content: null })), ...writes.map(([path, content]) => ({ path, content }))]);
        }
        this.#files = next;
        this.#diskDirs = dirs;
        this.#dirs = new Map(dirs);
      });
      this.error = '';
      if (!this.#dirty) this.status = 'saved'; // (edits made while writing are still waiting)
      this.d.onSaved?.();
      return true;
    } catch (e) {
      this.#dirty = true;
      this.status = 'error';
      this.error = `Could not save: ${e}`;
      return false;
    }
  }
}
