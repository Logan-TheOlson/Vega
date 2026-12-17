import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { DEFAULT_SYNC_LEVEL, SYNC_LEVELS, describeSync, isOffline, shortSync, pulledAnything, Scheduler, syncStatus, type SyncSummary } from './cloudsync';
import { history } from './undo.svelte';
import { store } from './store.svelte';

export type Drive = { provider: string; label: string; configured: boolean; account: string | null; syncable: boolean };

const KEY = 'vega.cloud.autosync';
const LEVEL_KEY = 'vega.cloud.syncpace';

/** Cloud accounts and syncing with them, by hand or by itself. One sync runs at a time, whoever asked for it. */
class Cloud {
  drives = $state<Drive[]>([]);
  /** The drive being synced, and how far it is. */
  syncing = $state<string | null>(null);
  progress = $state<{ done: number; total: number } | null>(null);
  /** What the last run of each drive did: a short line, the full sentence for its tooltip, and whether it failed. */
  results = $state<Record<string, { short: string; full: string; failed: boolean }>>({});
  offline = $state(false);
  error = $state('');
  last = $state<Date | null>(null);
  /** How often syncing happens by itself (an index into `SYNC_LEVELS`; 0: never). Kept on this computer only. */
  level = $state((() => {
    try {
      const n = Number(localStorage.getItem(LEVEL_KEY));
      if (localStorage.getItem(LEVEL_KEY) !== null && Number.isInteger(n) && n >= 0 && n < SYNC_LEVELS.length) return n;
      return localStorage.getItem(KEY) === '0' ? 0 : DEFAULT_SYNC_LEVEL; // (an earlier version kept only on or off)
    } catch { return DEFAULT_SYNC_LEVEL; }
  })());
  get auto() { return this.level > 0; }

  readonly #scheduler = new Scheduler({
    run: () => this.syncAll(),
    active: () => this.auto && this.connected,
    online: () => navigator.onLine,
    ...this.#timing()
  });

  #timing() { const l = SYNC_LEVELS[this.level]; return { debounceMs: l.saveMs, intervalMs: l.everyMs || 300_000 }; }

  get connected() { return this.drives.some((d) => d.account && d.syncable); }
  get status() {
    return syncStatus({ connected: this.connected, auto: this.auto, syncing: !!this.syncing, offline: this.offline, error: this.error, last: this.last });
  }

  /** Starts watching: after launch, after saves, on a timer, and when the connection returns. */
  async start() {
    await this.load();
    await listen<{ done: number; total: number }>('cloud-sync-progress', (e) => (this.progress = e.payload));
    store.onSaved(() => this.#scheduler.saved());
    window.addEventListener('online', () => { this.offline = false; this.#scheduler.request(); });
    window.addEventListener('offline', () => (this.offline = true));
    this.#scheduler.start();
  }

  async load() { try { this.drives = await invoke<Drive[]>('cloud_status'); } catch { this.drives = []; } }

  setLevel(i: number) {
    this.level = i;
    try { localStorage.setItem(LEVEL_KEY, String(i)); } catch { /* not remembered */ }
    this.#scheduler.setTiming(SYNC_LEVELS[i].saveMs, SYNC_LEVELS[i].everyMs);
    // (a short wait, so sliding past several stops does not sync at each one)
    clearTimeout(this.#settle);
    if (i > 0) this.#settle = setTimeout(() => this.#scheduler.request(), 1500);
  }
  #settle: ReturnType<typeof setTimeout> | undefined;

  async connect(d: Drive) {
    this.syncing = null;
    try { await invoke('cloud_connect', { provider: d.provider }); history.notify(`Connected to ${d.label}`); }
    catch (e) { history.notify(`${e}`, 10000); }
    await this.load();
    this.#scheduler.request();
  }

  /** Connects a WebDAV folder (Nextcloud, ownCloud, a NAS). Returns whether it worked; the reason is shown if not. */
  async connectWebdav(url: string, user: string, pass: string) {
    try { await invoke('cloud_connect_webdav', { url, user, pass }); history.notify('Connected to WebDAV'); }
    catch (e) { history.notify(`${e}`, 10000); return false; }
    await this.load();
    this.#scheduler.request();
    return true;
  }

  async disconnect(d: Drive) {
    try { await invoke('cloud_disconnect', { provider: d.provider }); } catch (e) { history.notify(`${e}`, 10000); }
    delete this.results[d.provider];
    await this.load();
  }

  /** Syncs every connected drive, one after the other. */
  async syncAll() { for (const d of this.drives.filter((x) => x.account && x.syncable)) await this.sync(d); }

  async sync(d: Drive) {
    if (this.syncing) return;
    this.syncing = d.provider; this.progress = null; this.error = '';
    try {
      await store.flushToDisk();
      const r = await invoke<SyncSummary>('cloud_sync', { provider: d.provider });
      if (pulledAnything(r)) await store.reloadFromDisk();
      this.offline = false;
      this.last = new Date();
      this.results[d.provider] = { short: shortSync(r, this.last), full: describeSync(r, this.last), failed: false };
    } catch (e) {
      const msg = `${e}`;
      if (isOffline(msg)) this.offline = true; else this.error = msg;
      this.results[d.provider] = { short: isOffline(msg) ? 'Offline' : 'Sync failed', full: `Sync stopped: ${msg}. It will try again.`, failed: !isOffline(msg) };
    }
    this.syncing = null;
  }
}

export const cloud = new Cloud();
