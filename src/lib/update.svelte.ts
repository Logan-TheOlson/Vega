import { invoke } from '@tauri-apps/api/core';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { store } from './store.svelte';
import { history } from './undo.svelte';
import { modules } from './modules/modules.svelte';
import type { CheckResult } from './modules/index';
import { autoCheckOn, fraction, setAutoCheck, shouldCheck } from './updates';

const LAST_KEY = 'vega.updateCheck';
const inApp = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window; // (a plain browser has nothing to update)

type Status = 'idle' | 'checking' | 'uptodate' | 'available' | 'downloading' | 'ready' | 'error';

/**
 * Finding and installing a new version. The banner asks first ("Update"), downloads it, and then waits for you to choose when
 * to restart. One check is one request (the Rust `update_check`): it tells of a new version and brings the signed module list.
 * Nothing is requested while "Check for updates automatically" is off. An automatic check (on start, then about every hour and when you come back to the window) stays quiet when there is nothing new or it cannot reach
 * the internet; checking by hand says so.
 */
class Updater {
  status = $state<Status>('idle');
  version = $state('');
  /** The new version's release notes (the release's text), if it came with any. */
  notes = $state('');
  progress = $state(0);
  /** What is new is only modules: the banner then names them (`version`), and updating just brings them up to date, as an app update would. */
  modulesOnly = $state(false);
  error = $state('');
  /** The banner was put away with "Later" (it comes back at the next check). */
  hidden = $state(false);
  /** Vega may check by itself (a check started by hand always works). */
  auto = $state(autoCheckOn());
  #update: Update | null = null;
  #timer: ReturnType<typeof setInterval> | undefined;

  /** Checks now and then on a timer, from the first screen. */
  start() {
    if (!inApp() || this.#timer) return;
    const tick = () => {
      if (!this.auto) return;
      let last: number | null = null;
      try { const v = localStorage.getItem(LAST_KEY); last = v ? Number(v) : null; } catch {}
      if (shouldCheck(last, Date.now())) void this.check(false);
    };
    setTimeout(tick, 4000); // (not while the app is still opening)
    this.#timer = setInterval(tick, 15 * 60_000);
    window.addEventListener('focus', tick); // (coming back to the app counts too)
  }

  async check(manual: boolean) {
    if (!inApp()) { if (manual) { this.status = 'error'; this.error = 'Updates are checked in the installed app.'; } return; }
    if (this.status === 'checking' || this.status === 'downloading' || this.status === 'ready') return;
    this.status = 'checking';
    this.error = '';
    try {
      const r = await invoke<CheckResult>('update_check');
      modules.applyCheck(r);
      if (!r.ok) throw new Error(r.error ?? 'offline');
      try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch {}
      if (r.app) {
        this.#update = null; // (the installer is fetched when you choose "Update")
        this.modulesOnly = false;
        this.version = r.app.version;
        this.notes = r.app.notes ?? '';
        this.hidden = false;
        this.status = 'available';
      } else if (modules.updates.length) { // a newer module counts as a new version of Vega: it is offered, and installed, the same way
        this.#update = null;
        this.modulesOnly = true;
        this.notes = '';
        this.version = modules.updates.map((e) => `${e.name} ${e.version}`).join(', ');
        this.hidden = false;
        this.status = 'available';
      } else this.status = manual ? 'uptodate' : 'idle';
    } catch (e) {
      this.status = manual ? 'error' : 'idle';
      this.error = manual ? "Couldn't check for updates. Are you online?" : '';
    }
  }

  /** Downloads the new version (it is installed when you choose to restart). */
  async download() {
    if (this.status !== 'available') return;
    this.status = 'downloading';
    this.progress = 0;
    let total: number | undefined, done = 0;
    try {
      if (!this.modulesOnly) {
        const update = (this.#update = await check()); // (you asked for it, so this is the one request for the installer's address)
        if (!update) throw new Error('gone');
        await update.download((e) => {
          if (e.event === 'Started') total = e.data.contentLength;
          else if (e.event === 'Progress') { done += e.data.chunkLength; this.progress = fraction(done, total); }
        });
      }
      // the modules you have come up to date together with the app, and only then (one that cannot be does not hold the app back)
      const late = await modules.updateAll();
      if (this.modulesOnly && late.length) throw new Error('modules'); // (nothing else was to be updated)
      if (late.length) history.notify(`Could not update ${late.join(', ')}. They stay as they are.`, 10000);
      this.status = 'ready';
    } catch {
      this.status = 'error';
      this.error = "The download didn't finish. Try again in a moment.";
    }
  }

  /** Installs what was downloaded and starts the new version. (On Windows the installer closes the app itself.) */
  async restart() {
    if ((!this.#update && !this.modulesOnly) || this.status !== 'ready') return;
    try {
      await store.workspace.flush(); // (everything is saved before the app closes)
      await this.#update?.install();
      await relaunch();
    } catch {
      this.status = 'error';
      this.error = "The update couldn't be installed. Download the newer installer from the Releases page.";
    }
  }

  later() { this.hidden = true; }

  setAuto(on: boolean) { this.auto = on; setAutoCheck(on); }
}

export const updater = new Updater();
