import { undo } from '@codemirror/commands';
import { listen } from '@tauri-apps/api/event';
import { StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { round1, simplify, strokePath, touches, type Stroke } from '../ink';
import { MAX_H, MIN_H, findSketches, serializeSketch, type Sketch } from '../sketch';
import { cssColor } from './inkmarks';

/**
 * Sketch blocks (see `sketch.ts`) drawn as a canvas in the note. The canvas is as wide as the column, and what is drawn on
 * it keeps its size when the window changes. Pen, mouse or finger draw; two fingers (or Ctrl and the wheel) zoom, and the
 * hand tool (or the middle button) moves the view; the lock makes it inert, so the page scrolls over it.
 */
const COLORS = ['text', 'accent', '#4169e1', '#2da36f'];
const PEN_W = 2.2, ERASER = 9, NS = 'http://www.w3.org/2000/svg';
const MIN_Z = 0.25, MAX_Z = 4;
/** The tool and colour, shared by every sketch in the note. */
const tool = { name: 'pen' as 'pen' | 'eraser' | 'hand', color: 'accent' };

const ICON = {
  pen: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3',
  eraser: 'M8 20h12 M5 13l8-8a2 2 0 0 1 3 0l3 3a2 2 0 0 1 0 3l-8 8H9L5 16a2 2 0 0 1 0-3z M9 9l6 6',
  hand: 'M8 13V5a1.5 1.5 0 0 1 3 0v6 M11 10V4a1.5 1.5 0 0 1 3 0v7 M14 10V6a1.5 1.5 0 0 1 3 0v8c0 4-2 6-5 6-3 0-4-1.5-5.5-4L5 13.5a1.5 1.5 0 0 1 2.5-1.5L8 13',
  undo: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
  unlocked: 'M6 11h12v9H6z M9 11V8a3 3 0 0 1 6 0',
  locked: 'M6 11h12v9H6z M9 11V8a3 3 0 0 1 6 0v3',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13'
};
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  parent?.append(e);
  return e;
}
const svgIcon = (name: keyof typeof ICON) => {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '16'); s.setAttribute('height', '16');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', ICON[name]);
  s.append(p);
  return s;
};
function pathOf(s: Stroke) {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', strokePath(s.pts));
  p.setAttribute('stroke', cssColor(s.color));
  p.setAttribute('stroke-width', String(s.w));
  if (s.hl) p.setAttribute('class', 'hl');
  return p;
}
const clampZ = (z: number) => Math.min(MAX_Z, Math.max(MIN_Z, z));

/** The sketches on screen, and the touchpad pinch the app reports (see `pinch_to_app` in lib.rs; the page itself is never told). */
const canvases = new Set<SketchCanvas>();
let pinching: SketchCanvas | undefined;
let listening = false;
/**
 * Who a scroll belongs to is decided where it starts: a scroll that began on the note keeps scrolling the note when the pointer
 * moves over a sketch, and one that began on a sketch keeps moving that sketch. A new scroll is one after a short pause.
 */
let scrollOwner: SketchCanvas | null = null, lastWheel = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('wheel', (e) => {
    const now = performance.now();
    if (now - lastWheel > 250) scrollOwner = ((e.target as Element | null)?.closest?.('.cm-sketch') as (HTMLElement & { _sketch?: SketchCanvas }) | null)?._sketch ?? null;
    lastWheel = now;
  }, { capture: true, passive: true });
}
function listenForPinch() {
  if (listening) return;
  listening = true;
  listen<[number, number, number, number]>('pinch', (e) => {
    const [scale, phase, x, y] = e.payload;
    if (phase === 0) pinching = [...canvases].find((c) => c.hit(x, y));
    pinching?.pinchBy(phase, scale, x, y);
    if (phase >= 2) pinching = undefined;
  }).catch(() => { listening = false; }); // (no app around it in a plain browser)
}

/** One sketch on screen. The widget keeps it (and its zoom and position) alive while the sketch's strokes change. */
class SketchCanvas {
  readonly dom = el('div', 'cm-sketch');
  private svg = document.createElementNS(NS, 'svg');
  private paths: SVGPathElement[] = [];
  private zoomLabel!: HTMLButtonElement;
  private lockBtn!: HTMLButtonElement;
  private tools = new Map<string, HTMLButtonElement>();
  private swatches: HTMLButtonElement[] = [];
  private w = 720;
  private z = 1; private px = 0; private py = 0;
  private resizer: ResizeObserver;

  constructor(private view: EditorView, private sketch: Sketch) {
    const { dom, svg } = this;
    svg.style.height = `${sketch.h}px`;
    dom.append(svg as unknown as HTMLElement);
    this.buildBar();
    this.listen();
    const grip = el('div', 'cm-sketch-grip', dom);
    grip.title = 'Drag to change the height';
    this.gripEvents(grip);
    // (done a frame later: changing things while the size is being reported makes the browser complain)
    this.resizer = new ResizeObserver(() => requestAnimationFrame(() => { this.w = dom.clientWidth || this.w; this.apply(); }));
    this.resizer.observe(dom);
    this.set(sketch);
    canvases.add(this);
    listenForPinch();
  }
  destroy() { this.resizer.disconnect(); canvases.delete(this); }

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
    this.paths.forEach((p) => p.remove());
    this.paths = sketch.strokes.map((s) => this.svg.appendChild(pathOf(s)));
    this.svg.style.height = `${sketch.h}px`;
    this.dom.classList.toggle('locked', !!sketch.locked);
    this.lockBtn.replaceChildren(svgIcon(sketch.locked ? 'locked' : 'unlocked') as unknown as Node);
    this.lockBtn.title = sketch.locked ? 'Unlock the sketch' : 'Lock the sketch';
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
    return [round1(this.px + (cx - r.left) / this.z), round1(this.py + (cy - r.top) / this.z)];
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
        else this.live?.setAttribute('d', strokePath(this.pts));
      }
    });
    const release = (e: PointerEvent, cancelled: boolean) => {
      if (!this.ptrs.delete(e.pointerId)) return;
      if (this.mode === 'draw') { cancelled ? this.cancelStroke() : this.endStroke(); this.mode = null; }
      else if (this.mode === 'pinch') this.mode = this.ptrs.size ? 'idle' : null; // a finger left over does not start a stroke
      else if (this.mode === 'pan' || this.mode === 'idle') { if (!this.ptrs.size) this.mode = null; }
    };
    svg.addEventListener('pointerup', (e) => release(e, false));
    svg.addEventListener('pointercancel', (e) => release(e, true));
    // Ctrl and the wheel zoom; plain scrolling (two fingers on a touchpad) moves the view while the pointer is over the sketch
    // (Shift turns a mouse wheel sideways). Lock the sketch to scroll the page over it instead.
    svg.addEventListener('wheel', (e) => {
      if (this.sketch.locked || scrollOwner !== this) return; // not this one's scroll: the page goes on scrolling
      e.preventDefault();
      if (e.ctrlKey) { this.zoomAbout(this.z * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); return; }
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      this.px += dx / this.z; this.py += dy / this.z;
      this.apply();
    }, { passive: false });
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
      const line = done.length < 4 ? [done[0], done[1], done[0] + 0.1, done[1]] : simplify(done, 0.8 / this.z);
      this.put({ ...sketch, strokes: [...sketch.strokes, { color: tool.color, w: PEN_W, pts: line.map(round1) }] });
    }
  }
  private erase(x: number, y: number) {
    this.sketch.strokes.forEach((s, i) => { if (!this.gone.has(i) && touches(s, x, y, ERASER / this.z)) { this.gone.add(i); this.paths[i].style.opacity = '.15'; } });
  }

  // ----- the bar -----
  private button(parent: HTMLElement, title: string, icon: keyof typeof ICON, run: () => void) {
    const b = el('button', 'tb', parent);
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
  private buildBar() {
    const bar = el('div', 'cm-sketch-bar', this.dom);
    for (const [name, title] of [['pen', 'Pen'], ['eraser', 'Eraser'], ['hand', 'Move the view']] as const) {
      this.tools.set(name, this.button(bar, title, name, () => { tool.name = name; this.mark(); }));
    }
    COLORS.forEach((c) => {
      const s = el('button', 'swatch', bar);
      s.type = 'button'; s.setAttribute('aria-label', `Colour ${c}`);
      s.style.background = cssColor(c);
      s.addEventListener('pointerdown', (e) => e.preventDefault());
      s.addEventListener('click', () => { tool.color = c; if (tool.name !== 'eraser') tool.name = 'pen'; this.mark(); });
      this.swatches.push(s);
    });
    this.button(bar, 'Undo', 'undo', () => undo(this.view)).classList.add('edit');
    this.lockBtn = this.button(bar, 'Lock the sketch', 'unlocked', () => this.put({ ...this.sketch, locked: !this.sketch.locked }));
    this.button(bar, 'Delete sketch', 'trash', () => this.write((f) => ({ from: Math.max(0, f.from - (this.view.state.doc.sliceString(f.from - 1, f.from) === '\n' ? 1 : 0)), to: f.to, insert: '' }))).classList.add('edit');
    for (const b of bar.querySelectorAll('.tb, .swatch')) if (b !== this.lockBtn) b.classList.add('edit');
    // the zoom, bottom right: a click goes back to the actual size
    const zoom = el('div', 'cm-sketch-zoom', this.dom);
    const mid = () => { const r = this.svg.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const plus = (t: string, f: () => void) => { const b = el('button', 'tb', zoom); b.type = 'button'; b.textContent = t; b.addEventListener('pointerdown', (e) => e.preventDefault()); b.addEventListener('click', f); return b; };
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
  constructor(readonly sketch: Sketch) { super(); }
  eq(o: SketchWidget) { return serializeSketch(o.sketch) === serializeSketch(this.sketch); }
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
  const out: Range<Decoration>[] = findSketches(state.doc.toString()).map((f) => Decoration.replace({ widget: new SketchWidget(f.sketch), block: true }).range(f.from, f.to));
  return Decoration.set(out);
};
export const sketchField = StateField.define<DecorationSet>({
  create: build,
  update: (set, tr) => (tr.docChanged ? build(tr.state) : set),
  provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((view) => view.state.field(f))]
});
