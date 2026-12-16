import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { describeSync, isOffline, pulledAnything, Scheduler, syncStatus, type SyncSummary } from './cloudsync';
import { history } from './undo.svelte';
import { store } from './store.svelte';

export type Drive = { provider: string; label: string; configured: boolean; account: string | null; syncable: boolean };

const KEY = 'vega.cloud.autosync';

/** Cloud accounts and syncing with them, by hand or by itself. One sync runs at a time, whoever asked for it. */
class Cloud {
  drives = $state<Drive[]>([]);
  /** The drive being synced, and how far it is. */
  syncing = $state<string | null>(null);
  progress = $state<{ done: number; total: number } | null>(null);
  /** What the last run of each drive did, in words. */
  results = $state<Record<string, string>>({});
  offline = $state(false);
  error = $state('');
  last = $state<Date | null>(null);
  /** Whether syncing happens by itself. Kept on this computer only. */
  auto = $state((() => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } })());

  readonly #scheduler = new Scheduler({
    run: () => this.syncAll(),
    active: () => this.auto && this.connected,
    online: () => navigator.onLine
  });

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

  setAuto(on: boolean) {
    this.auto = on;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* not remembered */ }
    if (on) this.#scheduler.request();
  }

  async connect(d: Drive) {
    this.syncing = null;
    try { await invoke('cloud_connect', { provider: d.provider }); history.notify(`Connected to ${d.label}`); }
    catch (e) { history.notify(`${e}`, 10000); }
    await this.load();
    this.#scheduler.request();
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
      this.results[d.provider] = describeSync(r, this.last);
    } catch (e) {
      const msg = `${e}`;
      if (isOffline(msg)) this.offline = true; else this.error = msg;
      this.results[d.provider] = `Sync stopped: ${msg}. It will try again.`;
    }
    this.syncing = null;
  }
}

export const cloud = new Cloud();
