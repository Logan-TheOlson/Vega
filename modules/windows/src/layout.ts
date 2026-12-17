import { kind, values, type Values } from './catalog';

/** One widget on the desktop. */
/** `pinned`: it cannot be dragged. */
export type Item = { id: string; kind: string; x: number; y: number; pinned: boolean; options: Values };

/** The widgets the user has put on the desktop, with where and how. Kept as text, so it is saved and loaded as one piece. */
export class Layout {
  items: Item[] = [];

  constructor(saved?: string | null) {
    try {
      const list = JSON.parse(saved ?? '[]');
      if (!Array.isArray(list)) return;
      for (const r of list) {
        const k = kind(r?.kind);
        if (!k || typeof r.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(r.id) || this.items.some((i) => i.id === r.id)) continue;
        this.items.push({ id: r.id, kind: k.id, x: Number.isFinite(r.x) ? r.x : 120, y: Number.isFinite(r.y) ? r.y : 160, pinned: r.pinned === true, options: values(k, r.options) });
      }
    } catch { /* nothing saved yet, or not readable: start empty */ }
  }

  /** Puts a new widget of the kind on the desktop, at the first spot of a diagonal run that no widget is on (so it never lands exactly on top of another). */
  add(kindId: string, id = `w${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`): Item | undefined {
    const k = kind(kindId);
    if (!k) return;
    let n = 0;
    const taken = (n: number) => this.items.some((i) => Math.abs(i.x - (120 + (n % 8) * 32 + Math.floor(n / 8) * 16)) < 8 && Math.abs(i.y - (160 + (n % 8) * 32)) < 8);
    while (taken(n) && n < 64) n++;
    const item = { id, kind: k.id, x: 120 + (n % 8) * 32 + Math.floor(n / 8) * 16, y: 160 + (n % 8) * 32, pinned: false, options: values(k, {}) };
    this.items.push(item);
    return item;
  }

  remove(id: string) { this.items = this.items.filter((i) => i.id !== id); }

  /** Changes one setting (checked against the kind's list). */
  set(id: string, key: string, value: unknown) {
    const item = this.items.find((i) => i.id === id);
    const k = item && kind(item.kind);
    if (item && k) item.options = values(k, { ...item.options, [key]: value });
  }

  pin(id: string, pinned: boolean) { const item = this.items.find((i) => i.id === id); if (item) item.pinned = pinned; }

  move(id: string, x: number, y: number) {
    const item = this.items.find((i) => i.id === id);
    if (item && !item.pinned && Number.isFinite(x) && Number.isFinite(y)) Object.assign(item, { x: Math.round(x), y: Math.round(y) });
  }

  toJSON() { return this.items; }
}
