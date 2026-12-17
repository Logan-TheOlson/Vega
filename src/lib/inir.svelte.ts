import { invoke } from '@tauri-apps/api/core';
import { applyTicks, buildSnapshot, DEFAULT_DATES_WINDOW, parseInbox } from './inir';
import { toIcs } from './ics';
import { ymd } from './model';
import { store } from './store.svelte';

const ON = 'vega.inir.on';
const DAYS = 'vega.inir.days';
export type InirStatus = { found: boolean; installed: boolean; calendar: boolean };

/** iNiR is a Linux desktop shell: the integration exists only there. */
export const inirAvailable = () => typeof navigator !== 'undefined' && /Linux/.test(navigator.userAgent);

/**
 * The iNiR integration (docs/adr/0003-inir-file-channel.md). While on: the Snapshot is rewritten soon after every
 * change and each few minutes, and the Inbox is read every couple of seconds. Both settings stay on this computer.
 */
class Inir {
  on = $state(read(ON) === '1');
  days = $state(Number(read(DAYS)) || DEFAULT_DATES_WINDOW);
  status = $state<InirStatus>({ found: false, installed: false, calendar: false });
  error = $state('');
  #busy = false;
  #debounce: ReturnType<typeof setTimeout> | undefined;
  #polls = 0;

  /** Starts watching, once the workspace has loaded. */
  async start() {
    if (!inirAvailable()) return;
    await this.refreshStatus();
    store.onSaved(() => this.#soon());
    setInterval(() => void this.#poll(), 2000);
    if (this.on) { await this.#takeInbox(); await this.writeSnapshot(); }
  }

  async refreshStatus() { try { this.status = await invoke<InirStatus>('inir_status'); } catch { /* keep the last */ } }

  async setOn(on: boolean) {
    this.on = on;
    save(ON, on ? '1' : '0');
    this.error = '';
    try {
      if (on) { await this.#takeInbox(); await this.writeSnapshot(); } else await invoke('inir_clear');
    } catch (e) { this.error = String(e); }
  }

  setDays(days: number) {
    this.days = days;
    save(DAYS, String(days));
    if (this.on) void this.writeSnapshot();
  }

  /** Adds Vega's dates to iNiR's calendar (or takes them out). Only ever from the button: it edits iNiR's config. */
  async setCalendar(on: boolean) { await this.#act('inir_calendar_set', { on }); }

  async install() { await this.#act('inir_install_widgets'); }
  async remove() { await this.#act('inir_remove_widgets'); }
  async #act(cmd: string, args?: Record<string, unknown>) {
    this.error = '';
    try { await invoke(cmd, args); } catch (e) { this.error = String(e); }
    await this.refreshStatus();
  }

  async writeSnapshot() {
    const snap = buildSnapshot(store, ymd(new Date()), this.days, Date.now());
    const name = (id: string | null) => store.subjects.find((s) => s.id === id)?.name;
    try {
      await invoke('inir_write_snapshot', { json: JSON.stringify(snap) });
      await invoke('inir_write_calendar', { ics: toIcs($state.snapshot(store.events), [], name) });
    } catch (e) { this.error = String(e); }
  }

  #soon() {
    if (!this.on) return;
    clearTimeout(this.#debounce);
    this.#debounce = setTimeout(() => void this.writeSnapshot(), 1000);
  }

  async #poll() {
    if (!this.on) return;
    await this.#takeInbox();
    if (++this.#polls % 150 === 0) await this.writeSnapshot(); // every five minutes, so a new day shows
  }

  /** Applies what the widgets recorded. The inbox is only cleared after it was applied, so a crash loses no tick. */
  async #takeInbox() {
    if (this.#busy) return;
    this.#busy = true;
    try {
      const text = await invoke<string>('inir_take_inbox');
      if (!text) return;
      applyTicks(parseInbox(text), store);
      await invoke('inir_inbox_done');
    } catch (e) { this.error = String(e); } finally { this.#busy = false; }
  }
}

function read(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
function save(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* not remembered */ } }

export const inir = new Inir();
