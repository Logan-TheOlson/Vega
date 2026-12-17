import { ymd } from './model';

/**
 * The one answer to "what day and minute is it?". Views and the store all ask here, so
 * they never disagree. Reading is always fresh; the 30 s timer (and waking the window)
 * only tells views to look again, which is how a window left open overnight rolls over.
 */
export class Clock {
  #beat = $state(0);
  #timer: ReturnType<typeof setInterval> | undefined;
  constructor(private readonly read: () => Date = () => new Date()) {}

  /** Today as YYYY-MM-DD. */
  get today(): string { void this.#beat; return ymd(this.read()); }
  /** The minute of the day (0 to 1439). */
  get minute(): number { void this.#beat; const d = this.read(); return d.getHours() * 60 + d.getMinutes(); }
  /** The current moment. */
  get now(): Date { void this.#beat; return this.read(); }

  /** Tell everything reading the clock to look again. */
  tick(): void { this.#beat++; }

  /** Keep the clock ticking (every 30 s, and when the window comes back into view). Safe to call twice. */
  start(): void {
    if (this.#timer !== undefined || typeof window === 'undefined') return;
    this.#timer = setInterval(() => this.tick(), 30_000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.tick(); });
  }
}

export const clock = new Clock();
