import { invoke } from '@tauri-apps/api/core';
import { importModule } from './dynamic';
import { dormantFences, type Known } from './dormant';
import { API_VERSION, makeHost } from './host';
import known from './known.json';
import { knownModules, updatesFor, type CheckResult, type Index } from './index';
import { ModuleLoader, type Loaded } from './loader';

const inApp = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** One host for every module. A module's build reads the editor classes from `globalThis.__vegaCm` as it loads (see scripts/build-modules.mjs). */
const host = makeHost();
(globalThis as { __vegaCm?: unknown }).__vegaCm = host.cm;

let violation: string | undefined;
if (typeof document !== 'undefined') {
  document.addEventListener('securitypolicyviolation', (e) => {
    if (e.blockedURI.includes('vegamod')) violation = `${e.violatedDirective}: ${e.blockedURI}`;
  });
}

/** Adds a stylesheet from a module and says when it has loaded (or could not). */
const addStyle = (url: string) =>
  new Promise<() => void>((ok, fail) => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: url });
    link.onload = () => ok(() => link.remove());
    link.onerror = () => { link.remove(); fail(new Error('Its stylesheet could not be loaded.')); };
    document.head.append(link);
  });

/** The installed modules, for the editor and for Settings. `rev` changes whenever something about them does. */
class Modules {
  list = $state<Loaded[]>([]);
  rev = $state(0);
  /** Whether the installed modules have been read yet. */
  ready = $state(false);
  /** The module list from the last good check (also kept on disk, so it is here offline), and why a newer one was not used. */
  index = $state<Index | null>(null);
  indexError = $state('');
  /** Something to say on a module's card or row: that it is being downloaded, or why that failed. */
  notes = $state<Record<string, string>>({});
  #loader = new ModuleLoader(
    {
      invoke,
      importModule,
      addStyle,
      makeHost: (id) => makeHost(id),
      apiVersion: API_VERSION,
      windows: typeof navigator !== 'undefined' && navigator.userAgent.includes('Windows'),
      lastViolation: () => violation
    },
    () => { this.list = this.#loader.list.map((m) => ({ ...m })); this.ready = this.#loader.ready; this.rev++; }
  );

  /** The Insert-menu entries of the running modules. */
  get widgets() { void this.rev; return this.#loader.widgets; }
  /** The widget fences that are not live right now, and why (for the cards that stand in for them). */
  get dormant() { void this.rev; return dormantFences(this.list, this.ready, this.catalog, this.notes); }
  /** Every module Vega knows of, installed or not (see `knownModules`). */
  get catalog() { void this.rev; return knownModules(this.index, known as Known[]); }
  /** Installed modules the list has a newer version of (updated by hand, or together with the next app update). */
  get updates() { void this.rev; return updatesFor(this.index, this.list); }
  get extensions() { void this.rev; return this.#loader.extensions; }
  start() {
    if (inApp()) {
      void invoke<Index | null>('modules_index').then((i) => { if (i && !this.index) this.index = i; }).catch(() => {});
      return this.#loader.start();
    }
    this.ready = true; // (a plain browser has no modules to wait for)
  }
  setEnabled = (id: string, on: boolean) => this.#loader.setEnabled(id, on);
  uninstall = (id: string) => this.#loader.uninstall(id);
  installFolder = (path: string) => this.#loader.installFolder(path);

  /** Takes in what the update check found (it is the only thing that fetches the module list). */
  applyCheck(r: CheckResult) {
    if (r.modules) this.index = r.modules;
    this.indexError = r.modulesError ?? '';
  }

  /** Downloads a module from the list (or its newer version) and starts it. A failure is said on its card. */
  /** Brings every installed module up to date from the list. Part of an app update. Returns the names of any that could not be. */
  async updateAll(): Promise<string[]> {
    const failed: string[] = [];
    for (const e of this.updates) {
      try { await this.#loader.installFromIndex(e.id, true); } catch { failed.push(e.name); }
    }
    return failed;
  }

  /** Module updates need no restart: they are installed in place. `updating` while it runs; `late` names any that could not be. */
  updating = $state(false);
  late = $state<string[]>([]);
  async updateNow() {
    if (this.updating) return;
    this.updating = true;
    try { this.late = await this.updateAll(); } finally { this.updating = false; }
  }

  /** A module's docs text (empty when it has none). */
  async docs(id: string): Promise<string> {
    try { return inApp() ? await invoke<string>('modules_docs', { id }) : ''; } catch { return ''; }
  }

  async get(id: string) {
    this.#say(id, 'Downloading…');
    try {
      await this.#loader.installFromIndex(id);
      this.#say(id, '');
    } catch (e) {
      this.#say(id, String(e));
    }
  }

  #say(id: string, text: string) {
    const { [id]: _gone, ...rest } = this.notes;
    this.notes = text ? { ...rest, [id]: text } : rest;
  }
}

export const modules = new Modules();
