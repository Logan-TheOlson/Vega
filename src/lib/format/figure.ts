import { StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import katex from 'katex';
import { findFigures, movePoint, niceStep, parseFigure, withLocked, type Figure } from '../figure';
import { describe } from './figureinfo';
import { FigureList } from './figurelist';
import { addDragged, addPoint, TOOLS, type ToolId } from '../figuretools';
import { planFigure, type Arg, type Op } from '../figurebuild';
import { focusState } from './focus';
import { addPinchTarget } from './pinch';
import { ownsScroll } from './scroll';

/**
 * Figure blocks (see `figure.ts`) drawn as a board in the note: graphs, geometry, things to move. Points with plain numbers
 * can be dragged, which rewrites their line. While the cursor is in the block it shows its commands, with the board below
 * following as they are typed. The plotting library is only loaded when a note has a figure.
 */
type Any = any; // (the library's own types are loose, and the board is only ever driven from here)

let loaded: Promise<Any> | undefined;
const loadLibrary = () => (loaded ??= Promise.all([import('jsxgraph'), import('../../../node_modules/jsxgraph/distrib/jsxgraph.css')]).then(([m]) => {
  const JXG = m.default as Any;
  (globalThis as Any).katex = katex;
  JXG.Options.jc.compile = false; // its formula compiler uses eval(), which the app does not allow; the interpreter does the same
  return JXG;
}));

const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const SERIES = ['#e5484d', '#30a46c', '#f76b15', '#a78bfa', '#e5c07b', '#3e63dd'];
/** The theme's colors, set as the library's defaults before a board is made. */
function applyTheme(JXG: Any) {
  const text = css('--text', '#ddd'), muted = css('--muted', '#889'), accent = css('--accent', '#8ab4ff');
  const O = JXG.Options, set = (o: Any, v: Any) => o && Object.assign(o, v);
  set(O.axis, { strokeColor: muted, highlightStrokeColor: muted });
  set(O.axis.ticks, { strokeColor: muted });
  set(O.axis.ticks.label, { strokeColor: muted });
  set(O.grid, { strokeColor: muted, strokeOpacity: 0.25, highlightStrokeColor: muted });
  set(O.text, { strokeColor: text, highlightStrokeColor: text });
  set(O.label, { strokeColor: text, highlightStrokeColor: text }); // (names of points and other objects)
  for (const k of ['point', 'glider', 'midpoint']) set(O[k], { strokeColor: accent, fillColor: accent, highlightStrokeColor: accent, highlightFillColor: accent });
  for (const k of ['line', 'segment', 'circle', 'curve', 'functiongraph']) set(O[k], { strokeColor: accent, highlightStrokeColor: accent });
  set(O.polygon, { fillColor: accent, fillOpacity: 0.12, highlightFillColor: accent, highlightFillOpacity: 0.18 });
  set(O.polygon.borders, { strokeColor: accent });
  set(O.slider, { strokeColor: muted, fillColor: accent, highlightStrokeColor: muted });
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement) => { const e = document.createElement(tag); e.className = cls; parent?.append(e); return e; };
const LOCK = ['<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'];
/** What the fit-to-everything button leaves out: functions (they go on forever) and what is made from them, and the sliders. */
const SKIP_FIT = new Set(['functiongraph', 'surface', 'fill', 'riemann', 'slider', 'perpendicular', 'parallel', 'bisector', 'arc', 'ellipse', 'angle']);
const boards = new Set<FigureBoard>();
let listShown = true; // the list beside figures, for all of them
if (typeof document !== 'undefined') {
  // a new theme: the colors are chosen when a board is made, so make them again
  let wait: ReturnType<typeof setTimeout> | undefined;
  new MutationObserver(() => { clearTimeout(wait); wait = setTimeout(() => boards.forEach((b) => b.rebuild()), 100); }).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
}

/** One figure on screen. The widget keeps it (and its zoom and position) alive while the text changes. */
class FigureBoard {
  readonly dom = el('div', 'cm-figure');
  private main = el('div', 'cm-figure-main', this.dom);
  private box = el('div', 'cm-figure-box', this.main);
  private key = el('div', 'cm-figure-key', this.main);
  private list = new FigureList((c) => this.write(c));
  private sliderDefs: { n: number; name: string; lo: number; hi: number; step: number; value: number; sl: Any }[] = [];
  private sliderValues = new Map<string, number>(); // where each slider was left (kept as the figure is drawn again)
  private items: { kind: string; el: Any; pts?: number[] }[] = []; // what is drawn, for fitting the view to it
  private colors = new Map<number, string>(); // each line's color, for the list
  private note = el('div', 'cm-figure-problems', this.dom);
  private board: Any;
  private shown = '';        // the text the board was last made from
  private written: string | null = null; // the text this board wrote itself (so it is not made again)
  private later: ReturnType<typeof setTimeout> | undefined;
  private resizer: ResizeObserver;
  private gone = false;
  private solid: Any = null;
  private color = ''; // the color the object being made was given (for the legend)
  private tool: ToolId | null = null; // the palette's tool in use, and the points picked so far for it
  private named = new Map<Any, string>(); // the points on the board, by the name of their line
  private bar!: HTMLElement;
  private hint!: HTMLElement;

  constructor(private view: EditorView, private body: string, readonly editing: boolean) {
    this.dom.append(this.list.dom);
    this.dom.append(this.note); // (below the board and the list)
    this.dom.classList.toggle('no-list', !listShown);
    if (!editing) this.edit();
    this.resizer = new ResizeObserver(() => requestAnimationFrame(() => this.fit()));
    // Ctrl and the wheel zoom about the pointer; plain scrolling (two fingers on a touchpad) moves the view while the pointer is over
    // the figure that scroll began on, and the note goes on scrolling otherwise (Shift turns a mouse wheel sideways)
    this.main.addEventListener('wheel', (e) => {
      if (!this.board || this.solid || this.locked || !ownsScroll(this.main)) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const [x, y] = this.board.getUsrCoordsOfMouse(e);
        if (e.deltaY < 0) this.board.zoomIn(x, y); else this.board.zoomOut(x, y);
        return;
      }
      const side = e.shiftKey && !e.deltaX, dx = side ? e.deltaY : e.deltaX, dy = side ? 0 : e.deltaY, o = this.board.origin.scrCoords;
      this.board.moveOrigin(o[1] - dx, o[2] - dy);
    }, { passive: false });
    this.palette();
    this.zoomBar();
    this.unpinch = addPinchTarget(this);
    boards.add(this);
    this.rebuild();
  }
  private unpinch: () => void;
  destroy() { this.gone = true; clearTimeout(this.later); this.resizer.disconnect(); window.removeEventListener('resize', this.onResize); this.unpinch(); boards.delete(this); this.free(); }

  /** The tools along the top: pick one, then click the board; what you draw is written into the figure's text. */
  private palette() {
    const bar = (this.bar = el('div', 'cm-figure-tools', this.main));
    const icon = (d: string) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const PATHS: Record<ToolId, string> = {
      point: '<circle cx="12" cy="12" r="2.5" fill="currentColor"/>', segment: '<circle cx="5" cy="18" r="1.6"/><circle cx="19" cy="6" r="1.6"/><path d="M6.2 16.8L17.8 7.2"/>',
      line: '<path d="M3 19L21 5"/>', circle: '<circle cx="12" cy="12" r="8"/>', polygon: '<path d="M5 18l3-12 11 4-3 9z"/>',
      midpoint: '<path d="M4 18L20 6"/><circle cx="12" cy="12" r="2" fill="currentColor"/>'
    };
    const buttons = new Map<string, HTMLButtonElement>();
    const button = (id: string, title: string, svg: string, run: () => void) => {
      const b = el('button', 'cm-figure-tool', bar);
      b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = svg;
      b.addEventListener('mousedown', (e) => { e.preventDefault(); run(); });
      buttons.set(id, b);
    };
    const show = () => { for (const [id, b] of buttons) b.classList.toggle('on', id === this.tool); };
    for (const t of TOOLS) button(t.id, t.title, icon(PATHS[t.id]), () => { this.use(this.tool === t.id ? null : t.id); show(); });
    this.hint = el('span', 'cm-figure-hint', bar);
    button('list', 'Show or hide the list', icon('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'), () => { listShown = !listShown; boards.forEach((b) => b.dom.classList.toggle('no-list', !listShown)); });
    this.useShown = show;
  }
  private useShown: () => void = () => {};
  private use(tool: ToolId | null) {
    this.tool = tool; this.drag = null;
    this.useShown();
    this.hint.textContent = tool ? (tool === 'point' ? 'click to place' : 'drag to draw') : '';
    this.box.style.cursor = tool ? 'crosshair' : '';
    this.rebuild(); // (points hold still while a tool is in hand, and the board does not pan)
  }
  /** The zoom, bottom right: in, out, and back to the view the text asks for. */
  private zoomBar() {
    const bar = (this.zoom = el('div', 'cm-figure-zoom', this.main));
    const add = (title: string, html: string, run: () => void) => {
      const b = el('button', 'cm-figure-tool', bar);
      b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = html;
      b.addEventListener('mousedown', (e) => { e.preventDefault(); if (this.board) run(); });
    };
    add('Center the view on the origin', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>', () => this.center());
    add('Zoom out', '−', () => this.board.zoomOut());
    add('Fit everything in the view', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>', () => this.fitAll());
    add('Back to the original view', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/></svg>', () => { const v = this.home; if (v) this.board.setBoundingBox(this.homeBox(v), false); });
    add('Zoom in', '+', () => this.board.zoomIn());
    const lock = el('button', 'cm-figure-tool cm-figure-lock', bar);
    lock.type = 'button'; lock.title = 'Lock the figure';
    lock.addEventListener('mousedown', (e) => { e.preventDefault(); this.write((b) => withLocked(b, !this.locked)); });
    this.lockButton = lock;
  }
  private lockButton!: HTMLButtonElement;
  /** Moves the view (not the zoom) so that the origin is in the middle. */
  private center() {
    const [x0, y1, x1, y0] = this.board.getBoundingBox(), w = x1 - x0, h = y1 - y0;
    this.board.setBoundingBox([-w / 2, h / 2, w / 2, -h / 2], false);
  }
  /** Zooms and moves the view until everything drawn (but functions) is in it, clear of the list when that is showing. */
  private fitAll() {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const add = (x: number, y: number) => { if (Number.isFinite(x) && Number.isFinite(y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } };
    for (const { kind, el, pts } of this.items) {
      if (el.visProp?.visible === false) continue;
      if (pts && (kind === 'scatter' || kind === 'plot' || kind === 'bars')) { for (let i = 0; i + 1 < pts.length; i += 2) add(pts[i], pts[i + 1]); if (kind === 'bars') add(pts[0], 0); }
      else if (el.point1 && el.point2) { add(el.point1.X(), el.point1.Y()); add(el.point2.X(), el.point2.Y()); }
      else if (kind === 'circle') { const r = el.Radius(), c = el.center; add(c.X() - r, c.Y() - r); add(c.X() + r, c.Y() + r); }
      else if (kind === 'polygon') el.vertices.forEach((v: Any) => add(v.X(), v.Y()));
      else if (kind === 'curve') el.points?.forEach((p: Any) => add(p.usrCoords[1], p.usrCoords[2]));
      else add(el.X(), el.Y());
    }
    if (!Number.isFinite(x0)) { const v = this.home; if (v) this.board.setBoundingBox(this.homeBox(v), false); return; }
    const pad = (a: number, b: number) => ((b - a) > 0 ? (b - a) * 0.1 : 1);
    const px = pad(x0, x1), py = pad(y0, y1);
    x0 -= px; x1 += px; y0 -= py; y1 += py;
    const { w, h } = this.sizes(), has = (c: string) => this.dom.classList.contains(c);
    const left = (!has('no-list') && !has('locked')) || has('has-sliders') ? 238 : 0, room = Math.max(60, w - left); // (the list covers the left of the board)
    const unit = Math.min(room / (x1 - x0), h / (y1 - y0)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, x = cx - (left + room / 2) / unit;
    this.board.setBoundingBox([x, cy + h / unit / 2, x + w / unit, cy - h / unit / 2], false);
  }
  private zoom!: HTMLElement;
  private locked = false;
  private home: Figure['view'] | null = null; // the view the text asks for

  /** Changes the figure's text (the board is then drawn again from it). */
  private write(change: (body: string) => string) {
    const f = this.found();
    if (!f) return;
    const next = change(f.body);
    this.view.dispatch({ changes: { from: f.bodyFrom, to: f.bodyTo, insert: next }, userEvent: 'input.figure' });
  }
  /** Where an event on the board is, in the figure's own coordinates, and the named point under it (if any). */
  private at(e: Any): { x: number; y: number; hit?: string } {
    const [x, y] = new this.JXG.Coords(this.JXG.COORDS_BY_SCREEN, this.board.getMousePosition(e, 0), this.board).usrCoords.slice(1);
    const under = this.board.getAllObjectsUnderMouse(e).find((o: Any) => this.named.has(o));
    return { x, y, hit: under && this.named.get(under) };
  }
  private drag: { from: { x: number; y: number; hit?: string }; temp: Any[] } | null = null;
  /** A press with a tool in hand: a point tool places a point; the others start a drag, drawn as it goes and written when let go. */
  private press(e: Any) {
    const tool = this.tool;
    if (!tool || !this.board || e.button > 0) return;
    const from = this.at(e), step = 10 / this.board.unitX;
    if (tool === 'point') { if (!from.hit) this.write((b) => addPoint(b, from.x, from.y, step).body); return; }
    const board = this.board, a = board.create('point', [from.x, from.y], { visible: false, fixed: true, withLabel: false });
    const b = board.create('point', [from.x, from.y], { visible: false, fixed: true, withLabel: false });
    const look = { strokeColor: css('--accent', '#8ab4ff'), dash: 2, strokeWidth: 2, fillOpacity: 0.1, withLabel: false, fixed: true, highlight: false };
    const shape = tool === 'circle' ? board.create('circle', [a, b], look)
      : tool === 'polygon' ? board.create('polygon', [a, [() => b.X(), () => a.Y()], b, [() => a.X(), () => b.Y()]], { ...look, vertices: { visible: false }, borders: look })
      : board.create(tool === 'line' ? 'line' : 'segment', [a, b], look);
    this.drag = { from, temp: [shape, b, a] };
  }
  private moveDrag(e: Any) {
    if (!this.drag) return;
    const to = this.at(e), b = this.drag.temp[1];
    b.setPosition(this.JXG.COORDS_BY_USER, [to.x, to.y]);
    this.board.update();
  }
  private release(e: Any) {
    const d = this.drag, tool = this.tool;
    if (!d || !tool) return;
    this.drag = null;
    const to = this.at(e), step = 10 / this.board.unitX;
    for (const o of d.temp) this.board.removeObject(o);
    if (Math.hypot(to.x - d.from.x, to.y - d.from.y) * this.board.unitX < 6) return; // (a click, not a drag)
    this.write((body) => addDragged(body, tool, d.from, to, step));
  }

  // a touchpad pinch over the board zooms about the fingers (see `pinch.ts`)
  private pinchFrom: { box: number[]; at: number[] } | null = null;
  hit(x: number, y: number) { const r = this.box.getBoundingClientRect(); return !!this.board && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }
  pinchBy(phase: number, scale: number, x: number, y: number) {
    if (!this.board) return;
    if (phase === 0) this.pinchFrom = { box: this.board.getBoundingBox(), at: this.board.getUsrCoordsOfMouse({ clientX: x, clientY: y }) };
    else if (phase === 1 && this.pinchFrom && scale > 0) {
      const { box: [x0, y1, x1, y0], at: [px, py] } = this.pinchFrom;
      this.board.setBoundingBox([px - (px - x0) / scale, py + (y1 - py) / scale, px + (x1 - px) / scale, py - (py - y0) / scale], false);
    }
  }

  /** The text changed (by typing, or the board's own writing). */
  set(body: string) {
    this.body = body;
    if (body === this.written || body === this.shown) return;
    clearTimeout(this.later);
    this.later = setTimeout(() => this.rebuild(), this.editing ? 150 : 0);
  }

  private edit() {
    const b = el('button', 'cm-figure-edit', this.main);
    b.type = 'button'; b.title = 'Edit the figure'; b.setAttribute('aria-label', 'Edit the figure');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16"/></svg>';
    b.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const f = this.found();
      if (f) { this.view.dispatch({ selection: { anchor: f.bodyFrom } }); this.view.focus(); }
    });
  }
  /** This figure's block in the note, found by where the widget is (the note may have moved on since it was made). */
  private found() {
    const pos = this.view.posAtDOM(this.dom);
    return findFigures(this.view.state.doc.toString()).find((f) => f.from === pos || f.to === pos);
  }

  private JXG: Any;
  private free() { if (this.board) { this.JXG?.JSXGraph.freeBoard(this.board); this.board = null; } }

  rebuild() {
    clearTimeout(this.later);
    const body = this.body, fig = parseFigure(body);
    loadLibrary().then((JXG) => {
      if (this.gone || body !== this.body) return;
      this.JXG = JXG;
      this.draw(JXG, body, fig);
    }).catch((e) => { this.note.textContent = `The figure could not be drawn: ${e}`; });
  }

  /** The figure is as wide as the note and as tall as the note is wide, but never taller than what shows of the note app (so it can always be seen whole). */
  private sizes() {
    const w = Math.max(160, Math.floor(this.dom.clientWidth || (this.dom.parentElement?.clientWidth || 640) - 2));
    return { w, h: Math.max(160, Math.min(w, Math.floor(this.room()))) };
  }
  /** The height of the visible part of the note app: the window, or the smallest scrolling panel around the note. */
  private room() {
    let h = window.innerHeight;
    for (let n = this.dom.parentElement; n; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && n.clientHeight > 0) h = Math.min(h, n.clientHeight);
    }
    const bar = this.dom.closest('.note-editor-wrap')?.querySelector(':scope > .note-toolbar') as HTMLElement | null; // (it sits over the top of the note)
    return h - (bar?.offsetHeight ?? 0) - 24;
  }
  private watching = false;
  private onResize = () => requestAnimationFrame(() => this.fit());
  /** Watches what the size depends on: the note's width and the panels it scrolls in. */
  private watch() {
    if (this.watching || !this.dom.parentElement) return;
    this.watching = true;
    window.addEventListener('resize', this.onResize);
    for (let n: HTMLElement | null = this.dom.parentElement; n; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if (n === this.dom.parentElement || o === 'auto' || o === 'scroll') this.resizer.observe(n);
    }
  }
  private setSize(h: number) {
    this.box.style.height = `${h}px`;
    this.dom.style.setProperty('--h', `${h}px`);
  }
  /** The figure's own area of the plane: its ranges fit a 640 px (or narrower note's) square, centered, and the rest of the board shows more of the plane (one scale for both axes, so the grid is uniform). */
  private homeBox(v: Figure['view']): number[] {
    const { w, h } = this.sizes(), unit = Math.min(w, 640) / Math.max(v.x1 - v.x0, v.y1 - v.y0), cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2;
    return [cx - w / unit / 2, cy + h / unit / 2, cx + w / unit / 2, cy - h / unit / 2];
  }
  private fit() {
    if (!this.board || this.gone) return;
    const { w, h } = this.sizes();
    if (Math.abs(w - this.board.canvasWidth) < 1 && Math.abs(h - this.board.canvasHeight) < 1) return;
    this.setSize(h);
    if (this.solid) { this.board.resizeContainer(w, h, true, false); return; }
    // the scale stays; a bigger board shows more of the plane, a smaller one less
    const [x0, y1, x1, y0] = this.board.getBoundingBox(), u = this.board.unitX, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; // (it grows and shrinks about its middle)
    this.board.resizeContainer(w, h, true, true);
    this.board.setBoundingBox([cx - w / u / 2, cy + h / u / 2, cx + w / u / 2, cy - h / u / 2], false);
  }

  private draw(JXG: Any, body: string, fig: Figure) {
    const plan = planFigure(fig), view = plan.view;
    // the same view as before keeps where the user has zoomed and moved to
    const same = this.board && this.shown && viewOf(this.shown) === viewOf(body);
    const keep = same && !view.d3 ? this.board.getBoundingBox() : null, units = same && !view.d3 ? [this.board.unitX, this.board.unitY] : null;
    const turn = same && view.d3 && this.solid ? [this.solid.az_slide.Value(), this.solid.el_slide.Value()] : null; // (how a 3D figure was turned)
    this.free();
    this.named.clear();
    this.colors.clear();
    this.items = [];
    this.sliderDefs = [];
    this.shown = body;
    applyTheme(JXG);
    this.watch();
    const { w: width, h: height } = this.sizes();
    this.setSize(height);
    const asp = width / height;
    const target = keep && units ? [keep[0], keep[1], keep[0] + width / units[0], keep[1] - height / units[0]] : this.homeBox(view);
    const board = (this.board = JXG.JSXGraph.initBoard(this.box, view.d3 ? {
      // a 3D figure: the board is only the page the 3D view is drawn on (drag to turn it)
      boundingbox: [-7 * asp, 7, 7 * asp, -7], axis: false, grid: false, keepAspectRatio: true,
      showCopyright: false, showNavigation: false, resize: { enabled: false }, // (the figure sizes its own board)
      pan: { enabled: false }, zoom: { wheel: false, pinch: false }
    } : {
      boundingbox: target, axis: view.axes && !plan.origin, grid: view.grid, keepAspectRatio: true,
      showCopyright: false, showNavigation: false, resize: { enabled: false }, // (the figure sizes its own board)
      pan: { enabled: true, needTwoFingers: true }, zoom: { wheel: false, pinch: true },
      defaultAxes: {
        x: { withLabel: !!view.xlabel, name: view.xlabel, label: { position: 'rt', offset: [-4, 14], anchorX: 'right', strokeColor: css('--muted', '#889') } },
        y: { withLabel: !!view.ylabel, name: view.ylabel, label: { position: 'rt', offset: [10, -4], strokeColor: css('--muted', '#889') } }
      }
    }));
    this.bar.hidden = view.d3; this.zoom.hidden = view.d3;
    this.home = view;
    this.locked = view.locked && !view.d3;
    this.dom.classList.toggle('locked', this.locked);
    this.lockButton.classList.toggle('on', this.locked);
    this.lockButton.title = this.locked ? 'Unlock the figure' : 'Lock the figure';
    this.lockButton.innerHTML = LOCK[this.locked ? 1 : 0];
    if (this.locked) board.setAttribute({ pan: { enabled: false }, zoom: { wheel: false, pinch: false } });
    if (!view.d3) { board.on('down', (e: Any) => this.press(e)); board.on('move', (e: Any) => this.moveDrag(e)); board.on('up', (e: Any) => this.release(e)); }
    if (this.tool) board.setAttribute({ pan: { enabled: false } });
    if (!view.d3) { board.resizeContainer(width, height, true, true); board.setBoundingBox(target, false); } // (the board may have been made before the page laid it out)
    const bb = board.getBoundingBox(), page = { ...view, x0: bb[0], y1: bb[1], x1: bb[2], y0: bb[3] }; // (where things go on the board itself)
    const solid = view.d3 ? board.create('view3d', [[-5.5, -5.5], [11, 11], [[view.x0, view.x1], [view.y0, view.y1], [view.z0, view.z1]]], this.look3()) : null;
    this.solid = solid;
    if (solid && turn) { solid.az_slide.setValue(turn[0]); solid.el_slide.setValue(turn[1]); }
    if (view.axes && plan.origin) {
      // axes at the left and bottom, with their labels, as on a plot of data
      const [ox, oy] = plan.origin, sx = niceStep(view.x1 - view.x0), sy = niceStep(view.y1 - view.y0, 5);
      const ticks = (d: number) => ({ ticksDistance: d, insertTicks: false, minorTicks: 0 });
      board.create('axis', [[ox, oy], [ox + 1, oy]], { withLabel: !!view.xlabel, name: view.xlabel, label: { position: 'rt', offset: [-4, 14], anchorX: 'right', strokeColor: css('--muted', '#889') }, ticks: ticks(sx) });
      board.create('axis', [[ox, oy], [ox, oy + 1]], { withLabel: !!view.ylabel, name: view.ylabel, label: { position: 'rt', offset: [10, -4], strokeColor: css('--muted', '#889') }, ticks: ticks(sy) });
      for (const g of board.objectsList.filter((o: Any) => o.elType === 'grid')) g.setAttribute({ majorStep: [sx, sy], minorElements: 0 });
    }
    if (view.title) board.create('text', [(page.x0 + page.x1) / 2, page.y1 - (page.y1 - page.y0) * 0.05, view.title], { anchorX: 'middle', fontSize: 16, fixed: true, cssStyle: 'font-weight:600' });
    const legend: [string, string][] = [];
    const made = new Map<string, Any>();
    let series = 0;
    const lines: { op: Op; el: Any }[] = [];
    const num = (a: Arg): Any => ('num' in a ? a.num : 'expr' in a ? JXG.createFunction(a.expr, board, '') : 0);
    const coord = (a: Arg): Any => ('num' in a ? a.num : 'expr' in a ? a.expr : 0);
    const ref = (a: Arg) => made.get((a as { ref: string }).ref);
    const pick = () => SERIES[series++ % SERIES.length];
    const w = page.x1 - page.x0, h = page.y1 - page.y0;
    for (const op of plan.ops) {
      try {
        this.color = '';
        const ctx = { num, coord, ref, pick, w, h, view: page, box: view };
        const e = solid && op.kind !== 'slider' ? this.create3(JXG, solid, op, ctx) : this.create(JXG, board, op, ctx);
        if (e && !SKIP_FIT.has(op.kind)) this.items.push({ kind: op.kind, el: e, pts: (op.args[0] as { pts?: number[] } | undefined)?.pts });
        if (e) lines.push({ op, el: e });
        if (e) { this.colors.set(op.n, this.color || css('--accent', '#8ab4ff')); made.set(op.name, e); if (op.named && !view.d3 && ['point', 'midpoint', 'intersect', 'glider'].includes(op.kind)) this.named.set(e, op.name); }
        if (e && op.look.name) legend.push([op.look.name, this.color || css('--accent', '#8ab4ff')]);
        if (op.free && e && !this.locked) this.moves(e, op.name);
      } catch (err) { plan.problems.push({ n: op.n, message: String((err as Error).message ?? err) }); }
    }
    this.key.replaceChildren(...legend.map(([n, c]) => { const row = el('div', 'cm-figure-key-row'); el('span', 'cm-figure-swatch', row).style.background = c; row.append(n); return row; }));
    this.key.hidden = !view.legend || !legend.length;
    this.note.textContent = plan.problems.sort((a, b) => a.n - b.n).map((p) => `line ${p.n}: ${p.message}`).join('\n');
    this.note.hidden = !plan.problems.length;
    let moving = false;
    this.list.setSliders(this.sliderDefs, (name, v) => {
      const d = this.sliderDefs.find((x) => x.name === name);
      if (!d || this.board !== board) return;
      this.sliderValues.set(name, v);
      d.sl.setValue(v);
      if (!moving) { moving = true; requestAnimationFrame(() => { moving = false; if (this.board === board) board.update(); }); } // (once a frame, however fast the slider is moved)
    });
    const info = () => this.list.setInfo(new Map(lines.map(({ op, el }) => [op.n, describe(op, el, made)])));
    let pending = false;
    info();
    board.on('update', () => { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; if (this.board === board) info(); }); } }); // (as things are dragged)
    this.dom.classList.toggle('has-sliders', this.sliderDefs.length > 0);
    this.list.update(body, this.colors, plan.problems, new Map(plan.ops.map((o) => [o.n, o.kind])));
    requestAnimationFrame(() => this.board === board && this.arrowColors(board)); // (the markers are made as the board is first drawn)
    this.fit();
  }

  /** Arrowheads (axes, vectors) take their line's color; the markers' `context-stroke` is not understood by every webview, which draws them black. */
  private arrowColors(board: Any) {
    for (const o of board.objectsList) {
      const color = o.visProp?.strokecolor;
      if (!color || !(o.visProp.lastarrow || o.visProp.firstarrow || o.elType === 'axis')) continue;
      for (const m of this.box.querySelectorAll(`marker[id*="_${o.id}Triangle"], marker[id*="_${o.id}Arrow"]`)) { m.setAttribute('fill', color); m.setAttribute('stroke', color); }
    }
  }

  /** The look of the 3D box: no white walls, quiet grid, the theme's colors. */
  private look3() {
    const muted = css('--muted', '#889'), text = css('--text', '#ddd'), name = { strokeColor: muted };
    const wall = { strokeColor: muted, fillColor: muted, polyhedron: { strokeColor: muted, strokeOpacity: 0.35, fillOpacity: 0.07, fillColorArray: [muted], shader: { enabled: false } } };
    return {
      projection: 'central', axesPosition: 'center',
      xPlaneRear: wall, yPlaneRear: wall, zPlaneRear: wall, xPlaneFront: { visible: false }, yPlaneFront: { visible: false }, zPlaneFront: { visible: false },
      xAxis: { strokeColor: muted, label: name }, yAxis: { strokeColor: muted, label: name }, zAxis: { strokeColor: muted, label: name }
    };
  }

  /** The same, for what lives in the 3D view (`solid`). */
  private create3(JXG: Any, solid: Any, op: Op, c: { num: (a: Arg) => Any; ref: (a: Arg) => Any; pick: () => string; /** the 3D box */ box: Figure['view'] }): Any {
    const { look } = op, a = op.args, board = solid.board;
    const paint = (col: string) => (col === 'text' ? css('--text', '#ddd') : col === 'accent' ? css('--accent', '#8ab4ff') : col);
    const col = look.color ? paint(look.color) : c.pick();
    this.color = col;
    const line = { strokeColor: col, highlightStrokeColor: col, strokeWidth: look.width ?? 2, ...(look.dash && { dash: 2 }), withLabel: false, ...(look.hidden && { visible: false }) };
    const face = { ...line, fillColor: look.fill ? paint(look.fill) : col, fillOpacity: 0.35 };
    const f = (i: number, vars: string) => JXG.createFunction((a[i] as { expr: string }).expr, board, vars);
    const range = (i: number): [Any, Any] => [c.num(a[i]), c.num(a[i + 1])];
    switch (op.kind) {
      case 'point': return solid.create('point3d', [c.num(a[0]), c.num(a[1]), c.num(a[2])], { name: op.named ? op.name : '', withLabel: look.label ?? op.named, label: { strokeColor: css('--text', '#ddd') }, size: look.size ?? 3, fixed: true, strokeColor: col, fillColor: col, highlightStrokeColor: col, highlightFillColor: col, ...(look.hidden && { visible: false }) });
      case 'segment': return solid.create('line3d', [c.ref(a[0]), c.ref(a[1])], { ...line, straightFirst: false, straightLast: false });
      case 'vector': return solid.create('line3d', [c.ref(a[0]), c.ref(a[1])], { ...line, straightFirst: false, straightLast: false, lastArrow: { type: 2, size: 6 } });
      case 'line': return solid.create('line3d', [c.ref(a[0]), c.ref(a[1])], line);
      case 'polygon': return solid.create('polygon3d', a.map(c.ref), { ...face, borders: { strokeColor: col } });
      case 'sphere': return solid.create('sphere3d', [c.ref(a[0]), c.num(a[1])], { ...line, strokeWidth: 1, fillColor: col, fillOpacity: 0.2 });
      case 'plane': { const [p, q, r] = a.map(c.ref); return solid.create('plane3d', [p, q, r], { ...face, strokeWidth: 1 }); }
      case 'surface': return solid.create('functiongraph3d', [f(0, 'x,y'), [c.box.x0, c.box.x1], [c.box.y0, c.box.y1]], { ...face, strokeWidth: 1, stepsU: 40, stepsV: 40 });
      case 'curve3': return solid.create('curve3d', [f(0, 't'), f(1, 't'), f(2, 't'), [c.num(a[3]), c.num(a[4])]], { ...line, strokeWidth: look.width ?? 3 });
      case 'psurface': return solid.create('parametricsurface3d', [f(0, 'u,v'), f(1, 'u,v'), f(2, 'u,v'), range(3), range(5)], { ...face, strokeWidth: 1, stepsU: 40, stepsV: 40 });
      case 'text': return solid.create('text3d', [c.num(a[0]), c.num(a[1]), c.num(a[2]), (a[3] as { str: string }).str], { fontSize: 16, strokeColor: look.color ? paint(look.color) : css('--text', '#ddd') });
    }
  }

  private create(JXG: Any, board: Any, op: Op, c: { num: (a: Arg) => Any; coord: (a: Arg) => Any; ref: (a: Arg) => Any; pick: () => string; w: number; h: number; view: Figure['view'] }): Any {
    const { look } = op, a = op.args;
    const name = { name: op.named ? op.name : '', withLabel: look.label ?? op.named };
    const paint = (col: string) => (col === 'text' ? css('--text', '#ddd') : col === 'accent' ? css('--accent', '#8ab4ff') : col);
    // how it looks: its own color, or the next in the series; then whatever the line asks for
    const style = (extra: Record<string, unknown> = {}, line = true) => {
      const col = look.color ? paint(look.color) : line ? c.pick() : undefined;
      if (col) this.color = col;
      return {
        ...(col && { strokeColor: col, highlightStrokeColor: col }), ...extra,
        ...(look.fill && { fillColor: paint(look.fill), fillOpacity: 0.25 }), ...(look.dash && { dash: 2 }),
        ...(look.width && { strokeWidth: look.width }), ...(look.hidden && { visible: false })
      };
    };
    const pointStyle = () => { const col = look.color && paint(look.color); if (col) this.color = col; return { ...name, size: look.size ?? 3, ...(col && { strokeColor: col, fillColor: col, highlightStrokeColor: col, highlightFillColor: col }), ...(look.hidden && { visible: false }) }; };
    const first = <T,>(r: T): T => (Array.isArray(r) ? r[0] : r); // (some constructions return the line and its helpers)
    switch (op.kind) {
      case 'point': return board.create('point', [c.coord(a[0]), c.coord(a[1])], { ...pointStyle(), fixed: !op.free || c.view.locked || !!this.tool, face: 'o' });
      case 'functiongraph': return board.create('functiongraph', [a[0] && 'expr' in a[0] ? a[0].expr : '', ...a.slice(1).map(c.num)], style({ strokeWidth: 2 }));
      case 'curve': return board.create('curve', [JXG.createFunction((a[0] as { expr: string }).expr, board, 't'), JXG.createFunction((a[1] as { expr: string }).expr, board, 't'), c.num(a[2]), c.num(a[3])], style({ strokeWidth: 2 }));
      case 'segment': return board.create('segment', [c.ref(a[0]), c.ref(a[1])], style({ strokeWidth: 2, withLabel: false }));
      case 'vector': return board.create('segment', [c.ref(a[0]), c.ref(a[1])], style({ strokeWidth: 2, withLabel: false, lastArrow: { type: 2, size: 6 } }));
      case 'line': return board.create('line', [c.ref(a[0]), c.ref(a[1])], style({ strokeWidth: 2, withLabel: false }));
      case 'ray': return board.create('line', [c.ref(a[0]), c.ref(a[1])], style({ strokeWidth: 2, withLabel: false, straightFirst: false }));
      case 'midpoint': return board.create('midpoint', [c.ref(a[0]), c.ref(a[1])], pointStyle());
      case 'circle': return board.create('circle', [c.ref(a[0]), 'ref' in a[1] ? c.ref(a[1]) : c.num(a[1])], style({ strokeWidth: 2, withLabel: false }));
      case 'polygon': return board.create('polygon', a.map(c.ref), { vertices: { withLabel: true }, ...style({}, false), ...(look.color && { fillColor: paint(look.color) }), borders: { strokeColor: look.color ? paint(look.color) : c.pick(), ...(look.dash && { dash: 2 }) } });
      case 'perpendicular': return first(board.create('perpendicular', [c.ref(a[1]), c.ref(a[0])], style({ strokeWidth: 2, withLabel: false })));
      case 'parallel': return first(board.create('parallel', [c.ref(a[1]), c.ref(a[0])], style({ strokeWidth: 2, withLabel: false })));
      case 'bisector': return first(board.create('bisector', [c.ref(a[0]), c.ref(a[1]), c.ref(a[2])], style({ strokeWidth: 2, withLabel: false })));
      case 'intersect': return board.create('intersection', [c.ref(a[0]), c.ref(a[1]), a[2] && 'num' in a[2] ? a[2].num : 0], pointStyle());
      case 'angle': return board.create('angle', [c.ref(a[0]), c.ref(a[1]), c.ref(a[2])], { ...name, withLabel: look.label ?? false, radius: 0.8, ...style({}, false) });
      case 'arc': return board.create('arc', [c.ref(a[0]), c.ref(a[1]), c.ref(a[2])], style({ strokeWidth: 2, withLabel: false }));
      case 'ellipse': return board.create('ellipse', [c.ref(a[0]), c.ref(a[1]), c.ref(a[2])], style({ strokeWidth: 2, withLabel: false }));
      case 'glider': return board.create('glider', [a[1] ? c.num(a[1]) : 0, a[2] ? c.num(a[2]) : 0, c.ref(a[0])], pointStyle());
      case 'scatter': {
        const d = (a[0] as { pts: number[] }).pts, col = look.color ? paint(look.color) : c.pick();
        this.color = col;
        // one marker per point is fine for a few hundred; more than that is drawn as a single curve of dots
        if (d.length <= 1000) { const g = d.map((_, i) => (i % 2 ? null : board.create('point', [d[i], d[i + 1]], { fixed: true, withLabel: false, size: look.size ?? 3, strokeColor: col, fillColor: col, highlightStrokeColor: col, highlightFillColor: col, ...(look.hidden && { visible: false }) }))).filter(Boolean); return g[0]; }
        const xs = d.filter((_, i) => i % 2 === 0), ys = d.filter((_, i) => i % 2 === 1);
        return board.create('curve', [xs, ys], { strokeColor: col, strokeWidth: (look.size ?? 3) * 2, lineCap: 'round', dash: 3 });
      }
      case 'plot': { const d = (a[0] as { pts: number[] }).pts; return board.create('curve', [d.filter((_, i) => i % 2 === 0), d.filter((_, i) => i % 2 === 1)], style({ strokeWidth: 2 })); }
      case 'bars': {
        const d = (a[0] as { pts: number[] }).pts, col = look.color ? paint(look.color) : c.pick();
        this.color = col;
        const chart = board.create('chart', [d.filter((_, i) => i % 2 === 0), d.filter((_, i) => i % 2 === 1)], { chartStyle: 'bar', width: a[1] && 'num' in a[1] ? a[1].num : 0.8, colors: [col], fillOpacity: 0.55, strokeColor: col });
        return Array.isArray(chart) ? chart[0] : chart;
      }
      case 'fill': return board.create('integral', [[c.num(a[1]), c.num(a[2])], c.ref(a[0])], { ...(look.color && { color: paint(look.color) }), label: { visible: false }, withLabel: false, curveLeft: { visible: false }, curveRight: { visible: false }, baseLeft: { visible: false }, baseRight: { visible: false }, ...(look.hidden && { visible: false }) });
      case 'riemann': return board.create('riemannsum', [JXG.createFunction((a[0] as { expr: string }).expr, board, 'x'), c.num(a[1]), 'left', c.num(a[2]), c.num(a[3])], { ...style({}, false), fillOpacity: 0.3 });
      case 'slider': {
        // the slider itself is a hidden holder of the value; the sliders pane has the one you move
        const [lo, hi, at, step = 0] = a.map((v) => ('num' in v ? v.num : 0));
        const sl = board.create('slider', [[0, 0], [1, 0], [lo, at, hi]], { name: op.name, visible: false, withLabel: false, ...(step > 0 && { snapWidth: step }) });
        const saved = this.sliderValues.get(op.name);
        if (saved !== undefined && saved >= lo && saved <= hi) sl.setValue(saved);
        if (!op.hidden) this.sliderDefs.push({ n: op.n, name: op.name, lo, hi, step, value: sl.Value(), sl });
        return sl;
      }
      case 'text': {
        const s = (a[2] as { str: string }).str, tex = /^\$(.*)\$$/s.exec(s);
        return board.create('text', [c.num(a[0]), c.num(a[1]), tex ? tex[1] : s], { useKatex: !!tex, fontSize: 16, fixed: true, ...(look.color && { strokeColor: paint(look.color) }) });
      }
    }
  }

  /** A free point was moved: its line says where it is now. */
  private moves(point: Any, name: string) {
    let moved = false;
    point.on('drag', () => { moved = true; });
    point.on('up', () => {
      if (!moved) return;
      moved = false;
      const f = this.found();
      const next = f ? movePoint(f.body, name, point.X(), point.Y(), 10 / this.board.unitX) : null;
      if (!f || next === null) return;
      this.written = next;
      this.view.dispatch({ changes: { from: f.bodyFrom, to: f.bodyTo, insert: next }, userEvent: 'input.figure' });
    });
  }
}
/** What the view line asks for (a different one means the board starts from it again). */
const viewOf = (body: string) => { const v = parseFigure(body).view; return JSON.stringify([v.x0, v.x1, v.y0, v.y1, v.z0, v.z1, v.d3, v.grid, v.axes, v.equal]); };

class FigureWidget extends WidgetType {
  constructor(readonly body: string, readonly editing: boolean) { super(); }
  eq(o: FigureWidget) { return o.body === this.body && o.editing === this.editing; }
  get estimatedHeight() { return 420; }
  ignoreEvent() { return true; }
  toDOM(view: EditorView) {
    const b = new FigureBoard(view, this.body, this.editing);
    (b.dom as Any)._figure = b;
    return b.dom;
  }
  updateDOM(dom: HTMLElement) {
    const b = (dom as Any)._figure as FigureBoard | undefined;
    if (!b || b.editing !== this.editing) return false;
    b.set(this.body);
    return true;
  }
  destroy(dom: HTMLElement) { ((dom as Any)._figure as FigureBoard | undefined)?.destroy(); }
}

/** The code shows only while the cursor (or a selection) is inside the block; selecting across a figure leaves it drawn. */
const editingIn = (state: EditorState, from: number, to: number) =>
  state.field(focusState, false) !== false && state.selection.ranges.some((r) => r.from >= from && r.to <= to);

const build = (state: EditorState): DecorationSet => {
  const out: Range<Decoration>[] = [];
  for (const f of findFigures(state.doc.toString())) {
    if (editingIn(state, f.from, f.to)) out.push(Decoration.widget({ widget: new FigureWidget(f.body, true), block: true, side: 1 }).range(f.to));
    else out.push(Decoration.replace({ widget: new FigureWidget(f.body, false), block: true }).range(f.from, f.to));
  }
  return Decoration.set(out, true);
};
export const figureField = StateField.define<DecorationSet>({
  create: build,
  update: (set, tr) => (tr.docChanged || tr.selection || tr.state.field(focusState, false) !== tr.startState.field(focusState, false) ? build(tr.state) : set),
  provide: (f) => EditorView.decorations.from(f)
});
