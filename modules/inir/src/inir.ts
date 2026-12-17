import type { Host } from '../../../src/lib/modules/host';
import { clear, inboxDone, takeInbox, writeSnapshot } from './channel';
import { applyTicks, buildSnapshot, DEFAULT_DATES_WINDOW, parseInbox } from '../../../src/lib/snapshot';
import { installWidgets, removeWidgets, widgetStatus } from './widgets';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The iNiR integration while the module runs: the Snapshot is rewritten soon after every change and each few minutes,
 * and the Inbox is read every couple of seconds. Switching the module off removes the Snapshot (see docs/adr/0003).
 */
export class Inir {
  days = DEFAULT_DATES_WINDOW;
  status = { found: false, installed: false };
  error = '';
  /** Called whenever something the panel shows changed. */
  onChange: () => void = () => {};
  #timers: ReturnType<typeof setInterval>[] = [];
  #debounce: ReturnType<typeof setTimeout> | undefined;
  #stopped = false;
  #busy = false;
  #polls = 0;
  #off: (() => void) | undefined;

  constructor(private host: Host) {
    const days = Number(host.storage.get('days'));
    if (days > 0) this.days = days;
  }

  async start() {
    try {
      await this.refreshStatus();
      await this.host.app.ready();
      if (this.#stopped) return;
      await this.#takeInbox();
      await this.writeSnapshot();
      this.#off = this.host.app.onSaved(() => this.#soon());
      this.#timers.push(setInterval(() => void this.#poll(), 2000));
    } catch (e) { this.error = String(e); this.onChange(); }
  }

  /** Stops, and leaves nothing of the channel behind. */
  stop() {
    this.#stopped = true;
    this.#off?.();
    clearTimeout(this.#debounce);
    this.#timers.forEach(clearInterval);
    void clear(this.host.files).catch(() => {});
  }

  async refreshStatus() {
    try { this.status = await widgetStatus(this.host.files); } catch { /* keep the last */ }
    this.onChange();
  }

  setDays(days: number) {
    this.days = days;
    this.host.storage.set('days', String(days));
    void this.writeSnapshot();
  }

  install() { return this.#act(() => installWidgets(this.host.files)); }
  remove() { return this.#act(() => removeWidgets(this.host.files)); }
  async #act(f: () => Promise<void>) {
    this.error = '';
    try { await f(); } catch (e) { this.error = String(e); }
    await this.refreshStatus();
  }

  async writeSnapshot() {
    if (this.#stopped) return;
    try { await writeSnapshot(this.host.files, buildSnapshot(this.host.app.data(), ymd(new Date()), this.days, Date.now())); } catch (e) { this.error = String(e); this.onChange(); }
  }

  #soon() {
    clearTimeout(this.#debounce);
    this.#debounce = setTimeout(() => void this.writeSnapshot(), 1000);
  }

  async #poll() {
    await this.#takeInbox();
    if (++this.#polls % 150 === 0) await this.writeSnapshot(); // every five minutes, so a new day shows
  }

  /** Applies what the widgets recorded. The inbox is only cleared after it was applied, so a crash loses no tick. */
  async #takeInbox() {
    if (this.#busy || this.#stopped) return;
    this.#busy = true;
    try {
      const text = await takeInbox(this.host.files);
      if (!text) return;
      const app = this.host.app; // (read afresh each time: a tick changes the tasks the next one is checked against)
      applyTicks(parseInbox(text), { get tasks() { return app.data().tasks; }, tick: app.tick });
      await inboxDone(this.host.files);
    } catch (e) { this.error = String(e); this.onChange(); } finally { this.#busy = false; }
  }
}
