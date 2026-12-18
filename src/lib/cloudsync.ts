/** What a sync run reports (see `Summary` in `sync.rs`). */
export type SyncSummary = {
  uploaded: number;
  downloaded: number;
  removed: number;
  removedHere: number;
  conflicts: number;
  unchanged: number;
  tooLarge: string[];
};

/** Did the run change files in the workspace, so the open notes need reading again? */
export const pulledAnything = (r: SyncSummary) => r.downloaded + r.removedHere + r.conflicts > 0;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One line for Settings: only what happened is listed. */
export function describeSync(r: SyncSummary, at: Date): string {
  const parts = [
    r.uploaded && `${r.uploaded} sent`,
    r.downloaded && `${r.downloaded} received`,
    r.removed && `${r.removed} removed from the drive`,
    r.removedHere && `${r.removedHere} removed here (kept in Deleted by sync)`,
    r.conflicts && `${plural(r.conflicts, 'conflict')} (the drive's version is kept as a conflicted copy)`
  ].filter(Boolean);
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  let line = `Synced ${time}: ${parts.length ? parts.join(', ') : 'nothing to do'}; ${r.unchanged} unchanged.`;
  if (r.tooLarge.length) line += ` Left out as too large (over 100 MB): ${r.tooLarge.join(', ')}.`;
  return line;
}

/** The same, short enough for one line beside the buttons (the full sentence goes in a tooltip). */
export function shortSync(r: SyncSummary, at: Date): string {
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const changed = r.uploaded + r.downloaded + r.removed + r.removedHere;
  const extra = [changed && `${changed} changed`, r.conflicts && plural(r.conflicts, 'conflict'), r.tooLarge.length && `${r.tooLarge.length} too large`].filter(Boolean);
  return `Synced ${time}${extra.length ? ` · ${extra.join(' · ')}` : ''}`;
}

/** The drive could not be reached (the backend says so in these words). */
export const isOffline = (message: string) => /are you online/i.test(message);

export type SyncKind = 'none' | 'off' | 'syncing' | 'offline' | 'error' | 'idle';
export type SyncState = { connected: boolean; auto: boolean; syncing: boolean; offline: boolean; error: string; last: Date | null };

/** What the status indicator shows: a short word for the sidebar, and a sentence for its tooltip. */
export function syncStatus(s: SyncState): { kind: SyncKind; label: string; detail: string } {
  const time = s.last?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!s.connected) return { kind: 'none', label: '', detail: '' };
  if (s.syncing) return { kind: 'syncing', label: 'Syncing…', detail: 'Syncing with your drive.' };
  if (s.error) return { kind: 'error', label: 'Sync error', detail: `Sync stopped: ${s.error}` };
  if (s.offline) return { kind: 'offline', label: 'Offline', detail: 'Cannot reach your drive. It will sync when you are back online.' };
  if (!s.auto) return { kind: 'off', label: 'Sync off', detail: `Automatic sync is off.${time ? ` Last synced ${time}.` : ''}` };
  return { kind: 'idle', label: time ? 'Synced' : 'Sync on', detail: time ? `Last synced ${time}.` : 'Syncs automatically.' };
}

/** What each state of the dot beside the refresh button looks like and means (the dot's look is in `app.css`, `.syncdot`, and follows the theme). */
export const SYNC_LEGEND: { kind: Exclude<SyncKind, 'none'>; label: string; meaning: string }[] = [
  { kind: 'idle', label: 'Synced', meaning: 'Up to date. Hover the dot for the time.' },
  { kind: 'syncing', label: 'Syncing', meaning: 'Sending or receiving changes.' },
  { kind: 'error', label: 'Error', meaning: 'The last sync failed. Hover the dot for why.' },
  { kind: 'offline', label: 'Offline', meaning: 'Drive not reachable. Retries when online.' },
  { kind: 'off', label: 'Sync off', meaning: 'Automatic sync is off.' }
];

/** How often Vega syncs by itself, top (never) to bottom (as you type). `saveMs`: the wait after saving stops (0: saving starts nothing). `everyMs`: the timer that looks for changes made elsewhere. */
export const SYNC_LEVELS: { label: string; saveMs: number; everyMs: number }[] = [
  { label: 'Never', saveMs: 0, everyMs: 0 },
  { label: 'Every 30 minutes', saveMs: 0, everyMs: 30 * 60_000 },
  { label: 'Every 5 minutes', saveMs: 0, everyMs: 5 * 60_000 },
  { label: 'Every minute', saveMs: 0, everyMs: 60_000 },
  { label: 'As you type', saveMs: 3_000, everyMs: 2 * 60_000 }
];
export const DEFAULT_SYNC_LEVEL = 4;

export type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };
export type SchedulerOptions = {
  /** Syncs once. Errors are its own business to show. */
  run: () => Promise<void>;
  /** Should automatic syncs happen at all right now (an account is connected, and the setting is on)? */
  active: () => boolean;
  online: () => boolean;
  timers?: Timers;
  /** After the last save, how long to wait before syncing. */
  debounceMs?: number;
  /** How often to check the drive for changes made elsewhere. */
  intervalMs?: number;
  /** How long after launch the first sync waits. */
  startMs?: number;
};

/**
 * When to sync by itself: soon after launch, a little after you stop saving, on a timer, and when the connection comes
 * back. One sync runs at a time: a request that arrives during a run makes it go once more when it ends.
 */
export class Scheduler {
  #o: Required<SchedulerOptions>;
  #running = false;
  #again = false;
  #debounce: unknown;
  #tick: unknown;
  #start: unknown;

  constructor(o: SchedulerOptions) {
    this.#o = { timers: { set: (f, ms) => setTimeout(f, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) }, debounceMs: 15_000, intervalMs: 300_000, startMs: 5_000, ...o };
  }

  start() {
    this.stop();
    this.#start = this.#o.timers.set(() => this.request(), this.#o.startMs);
    this.#arm();
  }

  #armed = false;
  #arm() {
    this.#armed = true;
    if (this.#tick !== undefined) this.#o.timers.clear(this.#tick);
    const tick = () => { this.request(); this.#tick = this.#o.timers.set(tick, this.#o.intervalMs); };
    this.#tick = this.#o.timers.set(tick, this.#o.intervalMs);
  }

  /** Changes how soon a save starts a sync (0: it does not) and how often the timer looks for changes made elsewhere. */
  setTiming(debounceMs: number, intervalMs: number) {
    this.#o.debounceMs = debounceMs;
    this.#o.intervalMs = intervalMs || 300_000;
    if (this.#armed) this.#arm();
  }

  stop() {
    this.#armed = false;
    for (const h of [this.#start, this.#tick, this.#debounce]) if (h !== undefined) this.#o.timers.clear(h);
    this.#start = this.#tick = this.#debounce = undefined;
  }

  /** Something was just saved: sync once things go quiet. */
  saved() {
    if (!this.#o.debounceMs) return;
    if (this.#debounce !== undefined) this.#o.timers.clear(this.#debounce);
    this.#debounce = this.#o.timers.set(() => { this.#debounce = undefined; this.request(); }, this.#o.debounceMs);
  }

  /** Syncs now if allowed. While offline or inactive it does nothing: the next trigger tries again. */
  request() {
    if (!this.#o.active() || !this.#o.online()) return;
    if (this.#running) { this.#again = true; return; }
    void this.#go();
  }

  async #go() {
    this.#running = true;
    try {
      do {
        this.#again = false;
        try { await this.#o.run(); } catch { /* shown by run */ }
      } while (this.#again && this.#o.active() && this.#o.online());
    } finally { this.#running = false; }
  }
}
