import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { store } from './store.svelte';
import { fraction, shouldCheck } from './updates';

const LAST_KEY = 'vega.updateCheck';
const inApp = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window; // (a plain browser has nothing to update)

type Status = 'idle' | 'checking' | 'uptodate' | 'available' | 'downloading' | 'ready' | 'error';

/**
 * Finding and installing a new version. The banner asks first ("Update"), downloads it, and then waits for you to choose when
 * to restart. An automatic check (on start, then about every hour and when you come back to the window) stays quiet when there is nothing new or it cannot reach
 * the internet; checking by hand says so.
 */
class Updater {
  status = $state<Status>('idle');
  version = $state('');
  progress = $state(0);
  error = $state('');
  /** The banner was put away with "Later" (it comes back at the next check). */
  hidden = $state(false);
  #update: Update | null = null;
  #timer: ReturnType<typeof setInterval> | undefined;

  /** Checks now and then on a timer, from the first screen. */
  start() {
    if (!inApp() || this.#timer) return;
    const tick = () => {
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
      const update = await check();
      try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch {}
      if (update) {
        this.#update = update;
        this.version = update.version;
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
    const update = this.#update;
    if (!update || this.status !== 'available') return;
    this.status = 'downloading';
    this.progress = 0;
    let total: number | undefined, done = 0;
    try {
      await update.download((e) => {
        if (e.event === 'Started') total = e.data.contentLength;
        else if (e.event === 'Progress') { done += e.data.chunkLength; this.progress = fraction(done, total); }
      });
      this.status = 'ready';
    } catch {
      this.status = 'error';
      this.error = "The download didn't finish. Try again in a moment.";
    }
  }

  /** Installs what was downloaded and starts the new version. (On Windows the installer closes the app itself.) */
  async restart() {
    if (!this.#update || this.status !== 'ready') return;
    try {
      await store.flush(); // (everything is saved before the app closes)
      await this.#update.install();
      await relaunch();
    } catch {
      this.status = 'error';
      this.error = "The update couldn't be installed. Download the newer installer from the Releases page.";
    }
  }

  later() { this.hidden = true; }
}

export const updater = new Updater();
