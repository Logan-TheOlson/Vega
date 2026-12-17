import type { Extension } from '@codemirror/state';
import { parseManifest, type Manifest, type WidgetDecl } from './manifest';

/** What the app keeps about an installed module (the same shape `modules.json` has). */
export type Entry = { version: string; enabled: boolean; manifest?: unknown; files: Record<string, string> };
export type Registry = { modules: Record<string, Entry>; removed: string[] };

/**
 * off: installed and switched off. loading: being started. active: running. failed: could not start (see `error`).
 * incompatible: made for a newer app than this one (see `error`), so not started.
 */
export type Status = 'off' | 'loading' | 'active' | 'failed' | 'incompatible';
export type Loaded = { id: string; version: string; enabled: boolean; status: Status; error?: string; manifest?: Manifest; extensions: Extension[] };
/** A widget a running module adds, for the Insert menu. */
export type Widget = WidgetDecl & { moduleId: string };

/** What a module's `main.js` exports: `activate(host)` gives its editor extensions (or `{ extensions, dispose }`). */
type Activated = Extension[] | { extensions?: Extension[]; dispose?: () => void } | void;
type Mod = { activate?: (host: unknown) => Activated | Promise<Activated> };

/** Where a module's file is served from: its own scheme (Windows reaches custom schemes as `http://<scheme>.localhost`). */
export const moduleUrl = (id: string, version: string, file: string, windows: boolean) =>
  `${windows ? 'http://vegamod.localhost' : 'vegamod://localhost'}/${id}/${version}/${file}`;

/** Everything the loader needs from outside, so it can be tested without a window. */
export type Deps = {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  importModule: (url: string) => Promise<Mod>;
  /** Adds a stylesheet; resolves with the function that removes it, rejects if it cannot load. */
  addStyle: (url: string) => Promise<() => void>;
  makeHost: (moduleId: string) => unknown;
  /** The newest module version this app can run. */
  apiVersion: number;
  windows: boolean;
  /** The most recent security-policy block on a module file, if any (to explain a failure). */
  lastViolation: () => string | undefined;
};

type Running = { removeStyle?: () => void; dispose?: () => void };

/**
 * Starts, stops and tracks the installed modules. A module that cannot start is marked failed with the reason and
 * nothing else is affected. The files are checked against their recorded hashes by the app each time they are read,
 * and every start fetches them again, so a changed file is caught at the next start.
 */
export class ModuleLoader {
  list: Loaded[] = [];
  /** Whether the installed modules have been read yet. */
  ready = false;
  #running = new Map<string, Running>();
  #queue: Promise<unknown> = Promise.resolve();
  #starts = 0;

  constructor(private d: Deps, private changed: () => void = () => {}) {}

  /** The Insert-menu entries of every running module. */
  get widgets(): Widget[] { return this.list.flatMap((m) => (m.status === 'active' ? (m.manifest?.widgets ?? []).map((w) => ({ ...w, moduleId: m.id })) : [])); }

  /** The editor extensions of every running module. */
  get extensions(): Extension[] { return this.list.flatMap((m) => (m.status === 'active' ? m.extensions : [])); }

  /** One thing at a time, so a quick toggle cannot interleave a start with a stop. */
  #run<T>(f: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(f, f);
    this.#queue = next.catch(() => {});
    return next;
  }

  /** Reads what is installed and starts every module that is switched on. */
  start() { return this.#run(() => this.#sync(true)); }

  async #sync(startEnabled: boolean) {
    const reg = await this.d.invoke<Registry>('modules_state').catch(() => ({ modules: {}, removed: [] }) as Registry);
    this.ready = true;
    for (const id of [...this.#running.keys()]) if (!reg.modules[id]) this.#stop(id);
    this.list = this.list.filter((m) => reg.modules[m.id]);
    for (const [id, e] of Object.entries(reg.modules)) {
      const old = this.list.find((m) => m.id === id);
      if (old && old.version !== e.version) this.#stop(id);
      const cur = this.list.find((m) => m.id === id);
      if (cur && cur.version === e.version && cur.enabled === e.enabled && cur.status !== 'failed') continue;
      const parsed = parseManifest(e.manifest);
      const next: Loaded = { id, version: e.version, enabled: e.enabled, status: 'off', extensions: [], ...('ok' in parsed && { manifest: parsed.ok }) };
      if ('error' in parsed && e.enabled) { next.status = 'failed'; next.error = parsed.error; }
      this.list = [...this.list.filter((m) => m.id !== id), next].sort((a, b) => a.id.localeCompare(b.id));
      if (e.enabled && startEnabled && next.manifest) await this.#activate(next, e, next.manifest);
    }
    this.changed();
  }

  async #activate(m: Loaded, e: Entry, manifest: Manifest) {
    if (manifest.apiVersion > this.d.apiVersion) {
      m.status = 'incompatible';
      m.error = `It was made for a newer Vega (module API ${manifest.apiVersion}; this Vega has ${this.d.apiVersion}). Update Vega to use it.`;
      return;
    }
    const clash = manifest.widgets.find((w) => this.list.some((o) => o !== m && o.status === 'active' && o.manifest?.widgets.some((x) => x.fence === w.fence)));
    if (clash) {
      m.status = 'failed';
      m.error = `The "${clash.fence}" widget already belongs to another module.`;
      return;
    }
    m.status = 'loading';
    this.changed();
    const run: Running = {};
    try {
      const url = (f: string) => moduleUrl(m.id, e.version, f, this.d.windows);
      if (e.files['style.css']) run.removeStyle = await this.d.addStyle(url('style.css'));
      const mod = await this.d.importModule(`${url('main.js')}?start=${++this.#starts}`); // (a new query fetches, and so checks, the file again)
      if (typeof mod.activate !== 'function') throw new Error('The module has no activate function.');
      const out = await mod.activate(this.d.makeHost(m.id));
      const given = Array.isArray(out) ? { extensions: out } : out || {};
      m.extensions = given.extensions ?? [];
      run.dispose = given.dispose;
      m.status = 'active';
      this.#running.set(m.id, run);
    } catch (err) {
      run.removeStyle?.();
      m.extensions = [];
      m.status = 'failed';
      m.error = await this.#explain(m.id, err);
    }
  }

  /** Why a start failed, as plainly as can be told: a changed file first, then a blocked load, then the module's own error. */
  async #explain(id: string, err: unknown): Promise<string> {
    const bad = await this.d.invoke<string[]>('modules_verify', { id }).catch(() => []);
    if (bad.length) return `Failed the integrity check: ${bad.join(', ')} changed since it was installed.`;
    const blocked = this.d.lastViolation();
    if (blocked) return `Blocked by the app's security policy (${blocked}).`;
    return (err instanceof Error && err.message) || 'It could not be started.';
  }

  #stop(id: string) {
    const r = this.#running.get(id);
    try { r?.dispose?.(); } catch { /* a module that fails to stop is still stopped */ }
    r?.removeStyle?.();
    this.#running.delete(id);
  }

  /** Switches a module on or off (the editors change at once, with no restart). */
  setEnabled(id: string, enabled: boolean) {
    return this.#run(async () => {
      await this.d.invoke('modules_set_enabled', { id, enabled });
      this.#stop(id);
      await this.#sync(true);
    });
  }

  uninstall(id: string) {
    return this.#run(async () => {
      this.#stop(id);
      await this.d.invoke('modules_uninstall', { id });
      await this.#sync(true);
    });
  }

  /** Installs the module in an unpacked folder, then starts it. */
  installFolder(path: string) { return this.#install('modules_install_folder', { path }); }
  /** Downloads and installs a module from the module list (see modules_net.rs), or a newer version of one. */
  installFromIndex(id: string, update = false) { return this.#install('modules_install_from_index', { id, update }); }

  #install(command: string, args: Record<string, unknown>) {
    return this.#run(async () => {
      const id = await this.d.invoke<string>(command, args);
      this.#stop(id);
      await this.#sync(true);
      return id;
    });
  }
}
