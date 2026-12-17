import type { Host } from '../../../src/lib/modules/host';
import { buildSnapshot, type Snapshot } from '../../../src/lib/snapshot';
import { cleanTheme, draw, type Theme } from './faces';
import { Layout } from './layout';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The most the Dates widget can look ahead; each widget then shows its own part. */
const WINDOW_DAYS = 30;

/** Vega's colors as the page has them now (the theme sets them as CSS variables on the page's root). */
function readTheme(): Theme {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n);
  return cleanTheme({ bg: v('--sidebar-rgb'), ink: v('--text'), sub: v('--muted'), line: v('--line'), acc: v('--accent-rgb'), danger: v('--danger') });
}

/**
 * The widgets on the Windows desktop while the module runs (see docs/adr/0004-windows-widgets.md): keeps the desktop's
 * panels in step with the layout and the app's data, and turns a click on a task into a tick after its undo time.
 */
export class Desk {
  layout: Layout;
  error = '';
  /** Called whenever something the settings panel shows changed. */
  onChange: () => void = () => {};
  #snap: Snapshot | undefined;
  #pending = new Map<string, ReturnType<typeof setTimeout>>();
  #stops: (() => void)[] = [];
  #timers: ReturnType<typeof setTimeout>[] = [];
  #stopped = false;
  #theme: Theme = readTheme();

  constructor(private host: Host) { this.layout = new Layout(host.storage.get('layout')); }

  async start() {
    try {
      await this.host.app.ready();
      if (this.#stopped) return;
      this.#stops.push(this.host.app.onSaved(() => this.#soon()));
      this.#stops.push(await this.host.desktop.onAction((id, a) => this.#act(id, a)));
      this.#stops.push(await this.host.desktop.onMoved((id, x, y) => { this.layout.move(id, x, y); this.#save(); }));
      // A change of Vega's theme shows on the widgets too.
      const watch = new MutationObserver(() => { const t = readTheme(); if (JSON.stringify(t) !== JSON.stringify(this.#theme)) { this.#theme = t; this.#render(); } });
      watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
      this.#stops.push(() => watch.disconnect());
      const again = setInterval(() => this.refresh(), 5 * 60 * 1000); // so a new day shows
      this.#stops.push(() => clearInterval(again));
      this.refresh();
    } catch (e) { this.#fail(e); }
  }

  /** Stops, takes every widget off the desktop and lets Vega close normally. */
  stop() {
    this.#stopped = true;
    this.#stops.forEach((f) => f());
    this.#timers.forEach(clearTimeout);
    this.#pending.forEach(clearTimeout);
    void this.host.desktop.sync([], false).catch(() => {});
  }

  add(kind: string) { if (this.layout.add(kind)) this.#changed(); }
  remove(id: string) { this.layout.remove(id); this.#changed(); }
  set(id: string, key: string, value: unknown) { this.layout.set(id, key, value); this.#changed(); }
  pin(id: string, pinned: boolean) { this.layout.pin(id, pinned); this.#changed(); }

  #changed() { this.#save(); this.#render(); this.onChange(); }
  #save() { this.host.storage.set('layout', JSON.stringify(this.layout)); }
  #fail(e: unknown) { this.error = String(e); this.onChange(); }

  /** Reads the data afresh and redraws. */
  refresh() {
    if (this.#stopped) return;
    this.#snap = buildSnapshot(this.host.app.data(), ymd(new Date()), WINDOW_DAYS, Date.now());
    this.#render();
  }

  #soon() { this.#timers.push(setTimeout(() => this.refresh(), 500)); }

  #render() {
    if (this.#stopped || !this.#snap) return;
    const snap = this.#snap;
    const pending = new Set(this.#pending.keys());
    const panels = this.layout.items.map((i) => ({ id: i.id, x: i.x, y: i.y, ...draw({ snap, options: i.options, kind: i.kind, pending, today: snap.today, theme: this.#theme, pinned: i.pinned }) }));
    this.host.desktop.sync(panels, panels.length > 0).catch((e) => this.#fail(e));
  }

  #act(id: string, action: string) {
    if (action === 'open') { void this.host.desktop.openApp(); return; }
    if (action === 'pin') { const it = this.layout.items.find((i) => i.id === id); if (it) this.pin(id, !it.pinned); return; }
    const key = action.startsWith('tick:') ? action.slice(5) : '';
    const item = this.layout.items.find((i) => i.id === id);
    if (!key || !item) return;
    const waiting = this.#pending.get(key);
    if (waiting) { clearTimeout(waiting); this.#pending.delete(key); this.#render(); return; } // ticked again: undone
    const [task, step] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    const done = () => { this.#pending.delete(key); this.host.app.tick(task, step || null); this.refresh(); };
    const secs = Number(item.options.undo ?? 4);
    if (secs <= 0) return done();
    this.#pending.set(key, setTimeout(done, secs * 1000));
    this.#render();
  }
}
