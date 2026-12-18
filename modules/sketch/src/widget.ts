import { undo } from '@codemirror/commands';
import { StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import type { Stroke } from '../../../src/lib/modules/host';
import { MAX_H, MIN_H, SPACINGS, findSketches, serializeSketch, type Backdrop, type Sketch } from './sketch';
import { host } from './host';

/**
 * Sketch blocks (see `sketch.ts`) drawn as a canvas in the note. The canvas is as wide as the column, and what is drawn on
 * it keeps its size when the window changes. Pen, mouse or finger draw; two fingers (or Ctrl and the wheel) zoom, and the
 * hand tool (or the middle button) moves the view; the lock makes it inert, so the page scrolls over it.
 */
const COLORS = ['text', 'accent', '#4169e1', '#2da36f'];
const PEN_W = 2.2, ERASER = 9, NS = 'http://www.w3.org/2000/svg';
const MIN_Z = 0.25, MAX_Z = 4;
/** The tool and color, shared by every sketch in the note. */
const tool = { name: 'pen' as 'pen' | 'eraser' | 'hand', color: 'accent' };

const ICON = {
  pen: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3',
  eraser: 'M8 20h12 M5 13l8-8a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3l-8 8H9L5 16a2 2 0 0 1 0-3z M9 9l6 6',
  hand: 'M8 13V5a1.5 1.5 0 0 1 3 0v6 M11 10V4a1.5 1.5 0 0 1 3 0v7 M14 10V6a1.5 1.5 0 0 1 3 0v8c0 4-2 6-5 6-3 0-4-1.5-5.5-4L5 13.5a1.5 1.5 0 0 1 2.5-1.5L8 13',
  undo: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
  unlocked: 'M6 11h12v9H6z M9 11V8a3 3 0 0 1 6 0',
  locked: 'M6 11h12v9H6z M9 11V8a3 3 0 0 1 6 0v3',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13',
  grid: 'M4 4h16v16H4z M4 9.3h16 M4 14.7h16 M9.3 4v16 M14.7 4v16',
  center: 'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'
};
const svgIcon = (name: keyof typeof ICON) => {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '16'); s.setAttribute('height', '16');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', ICON[name]);
  s.append(p);
  return s;
};
/** What identifies a stroke well enough to know it has not changed. */
const strokeKey = (s: Stroke) => `${s.color}|${s.w}|${s.hl ? 1 : 0}|${s.pts.length}|${s.pts[0]},${s.pts[1]}|${s.pts[s.pts.length - 2]},${s.pts[s.pts.length - 1]}`;
function pathOf(s: Stroke) {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', host.strokes.strokePath(s.pts));
  p.setAttribute('stroke', host.color.css(s.color));
  p.setAttribute('stroke-width', String(s.w));
  if (s.hl) p.setAttribute('class', 'hl');
  return p;
}
/** A small picture of a background: the spacing is shrunk to fit, but the three keep their proportions. */
function preview(bg?: Backdrop) {
  const W = 56, H = 38, svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', String(W)); svg.setAttribute('height', String(H));
  const p = document.createElementNS(NS, 'path');
  const paint = (fill: string, stroke: string) => { p.style.fill = fill; p.style.stroke = stroke; p.style.strokeWidth = '1'; p.style.strokeLinecap = 'round'; }; // (styles: the sketch's own CSS sets path fills)
  let d = '';
  if (bg) {
    // laid out from the middle outwards, so the picture is the same on both sides
    const n = bg.size * 0.42, half = bg.kind === 'grid' ? 0 : n / 2;
    const at = (mid: number, max: number) => { const out: number[] = []; for (let k = -Math.ceil(max / n); k <= Math.ceil(max / n); k++) { const v = mid + k * n + half; if (v > 1.5 && v < max - 1.5) out.push(v); } return out; };
    const xs = at(W / 2, W), ys = at(H / 2, H);
    if (bg.kind === 'grid') { for (const x of xs) d += `M${x} 0V${H}`; for (const y of ys) d += `M0 ${y}H${W}`; paint('none', 'var(--muted)'); p.style.opacity = '.8'; }
    else { for (const x of xs) for (const y of ys) d += `M${x} ${y}h.01`; paint('none', 'var(--muted)'); p.style.strokeWidth = '2.4'; }
  }
  p.setAttribute('d', d);
  svg.append(p);
  return svg;
}
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z));

/** One sketch on screen. The widget keeps it (and its zoom and position) alive while the sketch's strokes change. */
class SketchCanvas {
  readonly dom = host.el('div', 'cm-sketch');
  private svg = document.createElementNS(NS, 'svg');
  private paths: SVGPathElement[] = [];
  private keys: string[] = []; // what each drawn path shows, to tell which strokes changed
  private zoomLabel!: HTMLButtonElement;
  private lockBtn!: HTMLButtonElement;
  private tools = new Map<string, HTMLButtonElement>();
  private swatches: HTMLButtonElement[] = [];
  private w = 720;
  private z = 1; private px = 0; private py = 0;
  private resizer: ResizeObserver;
  private pattern = document.createElementNS(NS, 'pattern');
  private backdrop = document.createElementNS(NS, 'rect');
  private menu!: HTMLElement;
  private static count = 0;

  constructor(private view: EditorView, private sketch: Sketch) {
    const { dom, svg } = this;
    svg.style.height = `${sketch.h}px`;
    dom.append(svg as unknown as HTMLElement);
    // the background: a pattern tiled over a big rectangle, in the canvas's own space so it zooms and moves with the drawing
    const id = `sk-bg-${SketchCanvas.count++}`, defs = svg.appendChild(document.createElementNS(NS, 'defs'));
    this.pattern.setAttribute('id', id); this.pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    defs.append(this.pattern);
    for (const [k, v] of Object.entries({ x: '-20000', y: '-20000', width: '40000', height: '40000', fill: `url(#${id})` })) this.backdrop.setAttribute(k, v);
    svg.append(this.backdrop);
    this.buildBar();
    this.listen();
    const grip = host.el('div', 'cm-sketch-grip', dom);
    grip.title = 'Drag to change the height';
    this.gripEvents(grip);
    // (done a frame later: changing things while the size is being reported makes the browser complain)
    this.resizer = new ResizeObserver(() => requestAnimationFrame(() => { this.w = dom.clientWidth || this.w; this.apply(); }));
    this.resizer.observe(dom);
    this.set(sketch);
    this.unpinch = host.pinch.addTarget(this);
  }
  private unpinch: () => void;
  destroy() { this.resizer.disconnect(); this.unpinch(); }

  /** Whether a point (in window pixels) is on this sketch, and it can be pinched. */
  hit(x: number, y: number) {
    const r = this.svg.getBoundingClientRect();
    return !this.sketch.locked && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  private zoomAtStart = 1;
  /** A touchpad pinch over it: `phase` 0 fingers down, 1 moving, 2 and 3 up; `scale` is how far they have spread since the start. */
  pinchBy(phase: number, scale: number, x: number, y: number) {
    if (phase === 0) this.zoomAtStart = this.z;
    else if (phase === 1) this.zoomAbout(this.zoomAtStart * scale, x, y);
  }

  /** Shows these strokes (and this lock and height), keeping the zoom and position. */
  set(sketch: Sketch) {
    this.sketch = sketch;
    // only what differs from the first changed stroke on is drawn again (a new stroke adds one path, not all of them)
    const keys = sketch.strokes.map(strokeKey);
    let same = 0;
    while (same < keys.length && same < this.keys.length && keys[same] === this.keys[same]) same++;
    this.paths.splice(same).forEach((p) => p.remove());
    const fresh = document.createDocumentFragment();
    for (const s of sketch.strokes.slice(same)) { const p = pathOf(s); this.paths.push(p); fresh.append(p); }
    this.svg.append(fresh);
    this.keys = keys;
    this.svg.style.height = `${sketch.h}px`;
    this.dom.classList.toggle('locked', !!sketch.locked);
    this.lockBtn.replaceChildren(svgIcon(sketch.locked ? 'locked' : 'unlocked') as unknown as Node);
    this.lockBtn.title = sketch.locked ? 'Unlock the sketch' : 'Lock the sketch';
    this.drawBackdrop(sketch.bg);
    const now = sketch.bg ? `${sketch.bg.kind}:${sketch.bg.size}` : '';
    this.menu.querySelectorAll<HTMLElement>('.cm-sketch-pick').forEach((b) => b.classList.toggle('on', b.dataset.bg === now));
    this.apply();
  }

  private drawBackdrop(bg?: Backdrop) {
    this.pattern.replaceChildren();
    this.backdrop.style.display = bg ? '' : 'none';
    if (!bg) return;
    const n = bg.size;
    this.pattern.setAttribute('width', String(n)); this.pattern.setAttribute('height', String(n));
    if (bg.kind === 'grid') {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M${n} 0H0V${n}`); p.setAttribute('stroke', 'var(--line)'); p.setAttribute('stroke-width', '1');
      this.pattern.append(p);
    } else {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', String(n / 2)); c.setAttribute('cy', String(n / 2)); c.setAttribute('r', '1.4'); c.setAttribute('fill', 'var(--muted)'); c.setAttribute('opacity', '.55');
      this.pattern.append(c);
    }
  }
  /** Brings the drawing into view: its middle at the middle of the canvas, shrunk to fit if it is bigger; with nothing drawn, back to the corner. */
  private centerView() {
    const strokes = this.sketch.strokes;
    if (!strokes.length) { this.z = 1; this.px = 0; this.py = 0; this.apply(); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) for (let i = 0; i + 1 < s.pts.length; i += 2) { x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]); }
    this.z = clampZ(Math.min(1, (this.w * 0.9) / Math.max(1, x1 - x0), (this.sketch.h * 0.9) / Math.max(1, y1 - y0)));
    this.px = (x0 + x1) / 2 - this.w / this.z / 2; this.py = (y0 + y1) / 2 - this.sketch.h / this.z / 2;
    this.apply();
  }

  // ----- the view: what part of the canvas is shown, and how big -----
  private apply() {
    const { z, px, py, w } = this;
    this.svg.setAttribute('viewBox', `${px} ${py} ${w / z} ${this.sketch.h / z}`);
    this.zoomLabel.textContent = `${Math.round(z * 100)}%`;
  }
  private zoomAbout(z: number, cx: number, cy: number) { // keeps the point under (cx, cy), in client pixels, where it is
    const r = this.svg.getBoundingClientRect(), wx = this.px + (cx - r.left) / this.z, wy = this.py + (cy - r.top) / this.z;
    this.z = clampZ(z);
    this.px = wx - (cx - r.left) / this.z; this.py = wy - (cy - r.top) / this.z;
    this.apply();
  }
  private world(cx: number, cy: number): [number, number] {
    const r = this.svg.getBoundingClientRect();
    return [host.strokes.round1(this.px + (cx - r.left) / this.z), host.strokes.round1(this.py + (cy - r.top) / this.z)];
  }

  // ----- writing to the note -----
  /** Changes this block's text (the block is found again by where this widget is, as the note may have moved on). */
  private write(change: (f: ReturnType<typeof findSketches>[number]) => { from: number; to: number; insert: string }) {
    const pos = this.view.posAtDOM(this.dom), f = findSketches(this.view.state.doc.toString()).find((x) => x.from === pos);
    if (f) this.view.dispatch({ changes: change(f), userEvent: 'input.sketch' });
  }
  private put(next: Sketch) { this.write((f) => ({ from: f.bodyFrom, to: f.bodyTo, insert: serializeSketch(next) })); }

  // ----- pointers -----
  private ptrs = new Map<number, { x: number; y: number }>();
  private mode: 'draw' | 'pan' | 'pinch' | 'idle' | null = null;
  private pts: number[] | null = null;
  private live: SVGPathElement | null = null;
  private gone = new Set<number>();
  private pinch = { d: 1, z: 1, wx: 0, wy: 0 };
  private center() { const p = [...this.ptrs.values()]; return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1 }; }

  private listen() {
    const { svg } = this;
    svg.addEventListener('pointerdown', (e) => {
      if (this.sketch.locked) return;
      this.dom.classList.add('used'); // so the bar stays in view where there is no hover (touch)
      const hand = tool.name === 'hand' || e.button === 1;
      if (e.button > 0 && e.button !== 1) return;
      e.preventDefault();
      if (!this.ptrs.size) this.mode = null;
      svg.setPointerCapture(e.pointerId);
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.ptrs.size === 2) {
        this.cancelStroke();
        const c = this.center(), [wx, wy] = this.world(c.x, c.y);
        this.pinch = { d: c.d, z: this.z, wx, wy };
        this.mode = 'pinch';
        return;
      }
      if (this.ptrs.size > 2 || this.mode === 'idle') return;
      if (hand) { this.mode = 'pan'; return; }
      this.mode = 'draw';
      const [x, y] = this.world(e.clientX, e.clientY);
      this.pts = [x, y];
      this.gone = new Set();
      if (tool.name === 'eraser') this.erase(x, y);
      else this.live = svg.appendChild(pathOf({ color: tool.color, w: PEN_W, pts: this.pts }));
    });
    svg.addEventListener('pointermove', (e) => {
      const before = this.ptrs.get(e.pointerId);
      if (!before) return;
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.mode === 'pinch' && this.ptrs.size >= 2) {
        const c = this.center(), r = svg.getBoundingClientRect();
        this.z = clampZ(this.pinch.z * (c.d / this.pinch.d));
        this.px = this.pinch.wx - (c.x - r.left) / this.z; this.py = this.pinch.wy - (c.y - r.top) / this.z;
        this.apply();
      } else if (this.mode === 'pan') {
        this.px -= (e.clientX - before.x) / this.z; this.py -= (e.clientY - before.y) / this.z;
        this.apply();
      } else if (this.mode === 'draw' && this.pts) {
        const [x, y] = this.world(e.clientX, e.clientY), n = this.pts.length;
        if (Math.hypot(x - this.pts[n - 2], y - this.pts[n - 1]) < 1.2 / this.z) return;
        this.pts.push(x, y);
        if (tool.name === 'eraser') this.erase(x, y);
        else this.live?.setAttribute('d', host.strokes.strokePath(this.pts));
      }
    });
    const release = (e: PointerEvent, canceled: boolean) => {
      if (!this.ptrs.delete(e.pointerId)) return;
      if (this.mode === 'draw') { canceled ? this.cancelStroke() : this.endStroke(); this.mode = null; }
      else if (this.mode === 'pinch') this.mode = this.ptrs.size ? 'idle' : null; // a finger left over does not start a stroke
      else if (this.mode === 'pan' || this.mode === 'idle') { if (!this.ptrs.size) this.mode = null; }
    };
    svg.addEventListener('pointerup', (e) => release(e, false));
    svg.addEventListener('pointercancel', (e) => release(e, true));
    // Ctrl and the wheel zoom; plain scrolling (two fingers on a touchpad) moves the view while the pointer is over the sketch
    // (Shift turns a mouse wheel sideways). Lock the sketch to scroll the page over it instead.
    // (attached only while the pointer is over the sketch: a handler that can stop the page scrolling slows scrolling past it)
    const onWheel = (e: WheelEvent) => {
      if (this.sketch.locked || !host.scroll.owns(this.dom)) return; // not this one's scroll: the page goes on scrolling
      e.preventDefault();
      if (e.ctrlKey) { this.zoomAbout(this.z * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); return; }
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      this.px += dx / this.z; this.py += dy / this.z;
      this.apply();
    };
    svg.addEventListener('pointerenter', () => svg.addEventListener('wheel', onWheel, { passive: false }));
    svg.addEventListener('pointerleave', () => svg.removeEventListener('wheel', onWheel));
  }
  private cancelStroke() {
    this.pts = null;
    this.live?.remove(); this.live = null;
    this.paths.forEach((p) => (p.style.opacity = ''));
  }
  private endStroke() {
    const done = this.pts, { sketch } = this;
    this.pts = null;
    this.live?.remove(); this.live = null;
    if (!done) return;
    if (tool.name === 'eraser') {
      if (this.gone.size) this.put({ ...sketch, strokes: sketch.strokes.filter((_, i) => !this.gone.has(i)) });
    } else if (tool.name === 'pen') {
      const line = done.length < 4 ? [done[0], done[1], done[0] + 0.1, done[1]] : host.strokes.simplify(done, 0.8 / this.z);
      this.put({ ...sketch, strokes: [...sketch.strokes, { color: tool.color, w: PEN_W, pts: line.map(host.strokes.round1) }] });
    }
  }
  private erase(x: number, y: number) {
    this.sketch.strokes.forEach((s, i) => { if (!this.gone.has(i) && host.strokes.touches(s, x, y, ERASER / this.z)) { this.gone.add(i); this.paths[i].style.opacity = '.15'; } });
  }

  // ----- the bar -----
  private button(parent: HTMLElement, title: string, icon: keyof typeof ICON, run: () => void) {
    const b = host.el('button', 'tb', parent);
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
    b.append(svgIcon(icon) as unknown as Node);
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('click', run);
    return b;
  }
  private mark() {
    this.dom.dataset.tool = tool.name;
    for (const [n, b] of this.tools) b.classList.toggle('on', n === tool.name);
    this.swatches.forEach((s, i) => s.classList.toggle('on', COLORS[i] === tool.color));
  }
  /** The background choices, each a little picture of itself at its real spacing: made when the menu is first opened, not for every sketch in the note. */
  private fillMenu() {
    if (this.menu.childElementCount) return;
    const pick = (row: HTMLElement, label: string, bg?: Backdrop) => {
      const b = host.el('button', 'cm-sketch-pick', row);
      b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
      b.dataset.bg = bg ? `${bg.kind}:${bg.size}` : '';
      b.append(preview(bg) as unknown as Node);
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => { this.menu.hidden = true; const { bg: _old, ...rest } = this.sketch; this.put(bg ? { ...rest, bg } : rest); });
    };
    pick(host.el('div', 'cm-sketch-row', this.menu), 'Plain');
    for (const kind of ['grid', 'dots'] as const) {
      const row = host.el('div', 'cm-sketch-row', this.menu);
      SPACINGS.forEach((size, i) => pick(row, `${kind === 'grid' ? 'Grid' : 'Dots'}, ${['close', 'medium', 'wide'][i]}`, { kind, size }));
    }
    this.set(this.sketch); // (marks the one in use)
  }
  private buildBar() {
    const bar = host.el('div', 'cm-sketch-bar', this.dom);
    for (const [name, title] of [['pen', 'Pen'], ['eraser', 'Eraser'], ['hand', 'Move the view']] as const) {
      this.tools.set(name, this.button(bar, title, name, () => { tool.name = name; this.mark(); }));
    }
    COLORS.forEach((c) => {
      const s = host.el('button', 'swatch', bar);
      s.type = 'button'; s.setAttribute('aria-label', `Color ${c}`);
      s.style.background = host.color.css(c);
      s.addEventListener('pointerdown', (e) => e.preventDefault());
      s.addEventListener('click', () => { tool.color = c; if (tool.name !== 'eraser') tool.name = 'pen'; this.mark(); });
      this.swatches.push(s);
    });
    this.button(bar, 'Undo', 'undo', () => undo(this.view)).classList.add('edit');
    const bgBtn = this.button(bar, 'Background', 'grid', () => { this.fillMenu(); this.menu.hidden = !this.menu.hidden; });
    bgBtn.classList.add('edit');
    this.menu = host.el('div', 'cm-sketch-menu', this.dom);
    this.menu.hidden = true;
    this.dom.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.menu.hidden = true; }); // goes with the bar when the pointer leaves
    this.dom.addEventListener('pointerdown', (e) => { if (!this.menu.hidden && !(e.target as Element).closest('.cm-sketch-menu, .cm-sketch-bar')) this.menu.hidden = true; });
    this.lockBtn = this.button(bar, 'Lock the sketch', 'unlocked', () => this.put({ ...this.sketch, locked: !this.sketch.locked }));
    this.button(bar, 'Delete sketch', 'trash', () => this.write((f) => ({ from: Math.max(0, f.from - (this.view.state.doc.sliceString(f.from - 1, f.from) === '\n' ? 1 : 0)), to: f.to, insert: '' }))).classList.add('edit');
    for (const b of bar.querySelectorAll('.tb, .swatch')) if (b !== this.lockBtn) b.classList.add('edit');
    // the zoom, bottom right: a click goes back to the actual size
    const zoom = host.el('div', 'cm-sketch-zoom', this.dom);
    const mid = () => { const r = this.svg.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const plus = (t: string, f: () => void) => { const b = host.el('button', 'tb', zoom); b.type = 'button'; b.textContent = t; b.addEventListener('pointerdown', (e) => e.preventDefault()); b.addEventListener('click', f); return b; };
    const mid0 = plus('', () => this.centerView());
    mid0.append(svgIcon('center') as unknown as Node); mid0.title = 'Center the view on the drawing';
    plus('−', () => this.zoomAbout(this.z / 1.25, ...(mid() as [number, number]))).title = 'Zoom out';
    this.zoomLabel = plus('100%', () => { this.z = 1; this.px = 0; this.py = 0; this.apply(); });
    this.zoomLabel.title = 'Back to the actual size';
    plus('+', () => this.zoomAbout(this.z * 1.25, ...(mid() as [number, number]))).title = 'Zoom in';
    this.mark();
  }
  private gripEvents(grip: HTMLElement) {
    let sizing: { y: number; h: number } | null = null, h = this.sketch.h;
    grip.addEventListener('pointerdown', (e) => { if (this.sketch.locked) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); sizing = { y: e.clientY, h: this.sketch.h }; h = this.sketch.h; });
    grip.addEventListener('pointermove', (e) => {
      if (!sizing) return;
      h = Math.min(MAX_H, Math.max(MIN_H, Math.round(sizing.h + e.clientY - sizing.y)));
      this.svg.style.height = `${h}px`;
      this.svg.setAttribute('viewBox', `${this.px} ${this.py} ${this.w / this.z} ${h / this.z}`);
    });
    grip.addEventListener('pointerup', () => {
      if (!sizing) return;
      sizing = null;
      if (h !== this.sketch.h) this.put({ ...this.sketch, h });
    });
  }
}

class SketchWidget extends WidgetType {
  private text?: string;
  constructor(readonly sketch: Sketch) { super(); }
  private get ser() { return (this.text ??= serializeSketch(this.sketch)); } // (once per widget, not on every comparison)
  eq(o: SketchWidget) { return o.sketch === this.sketch || o.ser === this.ser; }
  get estimatedHeight() { return this.sketch.h; }
  ignoreEvent() { return true; }
  toDOM(view: EditorView) {
    const c = new SketchCanvas(view, this.sketch);
    (c.dom as any)._sketch = c;
    return c.dom;
  }
  /** The strokes changed: the canvas stays (with its zoom and position) and shows them. */
  updateDOM(dom: HTMLElement) {
    const c = (dom as any)._sketch as SketchCanvas | undefined;
    if (!c) return false;
    c.set(this.sketch);
    return true;
  }
  destroy(dom: HTMLElement) { ((dom as any)._sketch as SketchCanvas | undefined)?.destroy(); }
}

const build = (state: EditorState): DecorationSet => {
  if (host.source?.active(state)) return Decoration.none; // (source mode: the text shows)
  const out: Range<Decoration>[] = findSketches(state.doc.toString()).map((f) => Decoration.replace({ widget: new SketchWidget(f.sketch), block: true }).range(f.from, f.to));
  return Decoration.set(out);
};
export const sketchField = StateField.define<DecorationSet>({
  create: build,
  update: (set, tr) => (tr.docChanged || host.source?.active(tr.state) !== host.source?.active(tr.startState) ? build(tr.state) : set),
  provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((view) => view.state.field(f))]
});
