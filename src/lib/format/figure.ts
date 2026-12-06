import { StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import katex from 'katex';
import { findFigures, movePoint, niceStep, parseFigure, withHeight, withLocked, MAX_H, MIN_H, type Figure } from '../figure';
import { FigureList } from './figurelist';
import { addFunction, addPoint, addShape, TOOLS, type ToolId } from '../figuretools';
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
/** The theme's colours, set as the library's defaults before a board is made. */
function applyTheme(JXG: Any) {
  const text = css('--text', '#ddd'), muted = css('--muted', '#889'), accent = css('--accent', '#8ab4ff');
  const O = JXG.Options, set = (o: Any, v: Any) => o && Object.assign(o, v);
  set(O.axis, { strokeColor: muted, highlightStrokeColor: muted });
  set(O.axis.ticks, { strokeColor: muted });
  set(O.axis.ticks.label, { strokeColor: muted });
  set(O.grid, { strokeColor: muted, strokeOpacity: 0.25, highlightStrokeColor: muted });
  set(O.text, { strokeColor: text, highlightStrokeColor: text });
  for (const k of ['point', 'glider', 'midpoint']) set(O[k], { strokeColor: accent, fillColor: accent, highlightStrokeColor: accent, highlightFillColor: accent });
  for (const k of ['line', 'segment', 'circle', 'curve', 'functiongraph']) set(O[k], { strokeColor: accent, highlightStrokeColor: accent });
  set(O.polygon, { fillColor: accent, fillOpacity: 0.12, highlightFillColor: accent, highlightFillOpacity: 0.18 });
  set(O.polygon.borders, { strokeColor: accent });
  set(O.slider, { strokeColor: muted, fillColor: accent, highlightStrokeColor: muted });
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement) => { const e = document.createElement(tag); e.className = cls; parent?.append(e); return e; };
const LOCK = ['<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'];
const boards = new Set<FigureBoard>();
let listShown = true; // the list beside figures, for all of them
if (typeof document !== 'undefined') {
  // a new theme: the colours are chosen when a board is made, so make them again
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
  private colours = new Map<number, string>(); // each line's colour, for the list
  private note = el('div', 'cm-figure-problems', this.dom);
  private board: Any;
  private shown = '';        // the text the board was last made from
  private written: string | null = null; // the text this board wrote itself (so it is not made again)
  private later: ReturnType<typeof setTimeout> | undefined;
  private resizer: ResizeObserver;
  private gone = false;
  private solid: Any = null;
  private colour = ''; // the colour the object being made was given (for the legend)
  private tool: ToolId | null = null; // the palette's tool in use, and the points picked so far for it
  private picks: string[] = [];
  private named = new Map<Any, string>(); // the points on the board, by the name of their line
  private bar!: HTMLElement;
  private hint!: HTMLElement;

  constructor(private view: EditorView, private body: string, readonly editing: boolean) {
    this.dom.append(this.list.dom);
    this.dom.append(this.note); // (below the board and the list)
    this.dom.classList.toggle('no-list', !listShown);
    if (!editing) this.edit();
    this.resizer = new ResizeObserver(() => requestAnimationFrame(() => this.fit()));
    this.resizer.observe(this.dom);
    this.resizer.observe(this.box);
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
    this.grip();
    this.palette();
    this.zoomBar();
    this.unpinch = addPinchTarget(this);
    boards.add(this);
    this.rebuild();
  }
  private unpinch: () => void;
  destroy() { this.gone = true; clearTimeout(this.later); this.resizer.disconnect(); this.unpinch(); boards.delete(this); this.free(); }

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
    const show = () => { for (const [id, b] of buttons) b.classList.toggle('on', id === (this.tool ?? (formula.hidden ? '' : 'fx'))); };
    for (const t of TOOLS) button(t.id, t.title, icon(PATHS[t.id]), () => { this.use(this.tool === t.id ? null : t.id); formula.hidden = true; show(); });
    const formula = el('input', 'cm-figure-formula', bar);
    button('fx', 'Function', '<span class="cm-figure-fx">f(x)</span>', () => { this.use(null); formula.hidden = !formula.hidden; show(); if (!formula.hidden) formula.focus(); });
    bar.insertBefore(buttons.get('fx')!, formula);
    formula.hidden = true; formula.placeholder = 'sin(x)'; formula.spellcheck = false;
    formula.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { formula.hidden = true; show(); }
      else if (e.key === 'Enter' && formula.value.trim()) { this.write((b) => addFunction(b, formula.value)); formula.value = ''; formula.hidden = true; show(); }
    });
    this.hint = el('span', 'cm-figure-hint', bar);
    button('list', 'Show or hide the list', icon('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'), () => { listShown = !listShown; boards.forEach((b) => b.dom.classList.toggle('no-list', !listShown)); });
    this.useShown = show;
  }
  private useShown: () => void = () => {};
  private use(tool: ToolId | null) {
    this.tool = tool; this.picks = [];
    this.useShown();
    this.hint.textContent = tool ? (tool === 'point' ? 'click to place' : 'pick a point') : '';
    this.box.style.cursor = tool ? 'crosshair' : '';
  }
  /** The zoom, bottom right: in, out, and back to the view the text asks for. */
  private zoomBar() {
    const bar = (this.zoom = el('div', 'cm-figure-zoom', this.main));
    const add = (title: string, html: string, run: () => void) => {
      const b = el('button', 'cm-figure-tool', bar);
      b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = html;
      b.addEventListener('mousedown', (e) => { e.preventDefault(); if (this.board) run(); });
    };
    add('Centre the view on the points', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>', () => this.centre());
    add('Zoom out', '−', () => this.board.zoomOut());
    add('Back to the original view', '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>', () => { const v = this.home; if (v) this.board.setBoundingBox([v.x0, v.y1, v.x1, v.y0], v.equal); });
    add('Zoom in', '+', () => this.board.zoomIn());
    const lock = el('button', 'cm-figure-tool cm-figure-lock', bar);
    lock.type = 'button'; lock.title = 'Lock the figure';
    lock.addEventListener('mousedown', (e) => { e.preventDefault(); this.write((b) => withLocked(b, !this.locked)); });
    this.lockButton = lock;
  }
  private lockButton!: HTMLButtonElement;
  /** Moves the view (not the zoom) to the middle of the points; with none, back to the original view. */
  private centre() {
    const pts = [...this.named.keys()];
    if (!pts.length) { const v = this.home; if (v) this.board.setBoundingBox([v.x0, v.y1, v.x1, v.y0], v.equal); return; }
    const xs = pts.map((p) => p.X()), ys = pts.map((p) => p.Y()), [x0, y1, x1, y0] = this.board.getBoundingBox();
    const dx = (Math.min(...xs) + Math.max(...xs) - x0 - x1) / 2, dy = (Math.min(...ys) + Math.max(...ys) - y0 - y1) / 2;
    this.board.setBoundingBox([x0 + dx, y1 + dy, x1 + dx, y0 + dy], false);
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
  /** A click on the board with a tool in hand: it picks a point (making one where there is none) and finishes a shape when it has enough. */
  private click(e: Any) {
    const tool = TOOLS.find((t) => t.id === this.tool);
    if (!tool || !this.board || e.button > 0) return;
    const under = this.board.getAllObjectsUnderMouse(e).find((o: Any) => this.named.has(o)), hit = under && this.named.get(under);
    if (hit && !tool.picks) return; // (a point tool does not put a point on a point)
    const [x, y] = new this.JXG.Coords(this.JXG.COORDS_BY_SCREEN, this.board.getMousePosition(e, 0), this.board).usrCoords.slice(1);
    const step = 10 / this.board.unitX;
    let name = hit as string | undefined;
    this.write((body) => {
      if (!name) { const r = addPoint(body, x, y, step); body = r.body; name = r.name; }
      if (!tool.picks) return body;
      if (tool.id === 'polygon' && this.picks.length >= 3 && name === this.picks[0]) { const done = addShape(body, tool.id, this.picks); this.picks = []; return done; }
      if (name === this.picks[this.picks.length - 1]) return body;
      this.picks.push(name);
      if (this.picks.length === tool.picks) { const done = addShape(body, tool.id, this.picks); this.picks = []; return done; }
      return body;
    });
    this.hint.textContent = tool.id === 'point' ? 'click to place' : this.picks.length ? (tool.id === 'polygon' && this.picks.length >= 3 ? 'pick more, or the first again' : 'pick the next point') : 'pick a point';
  }

  /** The strip along the bottom that drags the figure taller or shorter (written into its `view:` line). */
  private grip() {
    const g = el('div', 'cm-figure-grip', this.main);
    g.title = 'Drag to change the height';
    let from: { y: number; h: number } | null = null, h = 0;
    g.addEventListener('pointerdown', (e) => { e.preventDefault(); g.setPointerCapture(e.pointerId); from = { y: e.clientY, h: this.box.clientHeight }; h = from.h; });
    g.addEventListener('pointermove', (e) => {
      if (!from || !this.board) return;
      h = Math.min(MAX_H, Math.max(MIN_H, Math.round(from.h + e.clientY - from.y)));
      this.box.style.height = `${h}px`;
      this.dom.style.setProperty('--h', `${h}px`);
      this.board.resizeContainer(this.box.clientWidth, h, false, false);
    });
    g.addEventListener('pointerup', () => {
      if (!from) return;
      const changed = h !== from.h;
      from = null;
      const f = this.found();
      if (!changed || !f) return;
      const next = withHeight(f.body, h);
      this.written = next; this.shown = next;
      this.view.dispatch({ changes: { from: f.bodyFrom, to: f.bodyTo, insert: next }, userEvent: 'input.figure' });
    });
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

  private fit() {
    if (!this.board || this.gone) return;
    const w = this.box.clientWidth;
    if (w > 0 && Math.abs(w - this.board.canvasWidth) > 1) this.board.resizeContainer(w, this.board.canvasHeight, false, false);
  }

  private draw(JXG: Any, body: string, fig: Figure) {
    const plan = planFigure(fig), view = plan.view;
    // the same view as before keeps where the user has zoomed and moved to
    const same = this.board && this.shown && viewOf(this.shown) === viewOf(body);
    const keep = same && !view.d3 ? this.board.getBoundingBox() : null;
    const turn = same && view.d3 && this.solid ? [this.solid.az_slide.Value(), this.solid.el_slide.Value()] : null; // (how a 3D figure was turned)
    this.free();
    this.named.clear();
    this.colours.clear();
    this.shown = body;
    applyTheme(JXG);
    this.box.style.height = `${view.h}px`;
    this.dom.style.setProperty('--h', `${view.h}px`);
    const asp = Math.max(0.4, (this.box.clientWidth || 640) / view.h);
    const board = (this.board = JXG.JSXGraph.initBoard(this.box, view.d3 ? {
      // a 3D figure: the board is only the page the 3D view is drawn on (drag to turn it)
      boundingbox: [-7 * asp, 7, 7 * asp, -7], axis: false, grid: false, keepAspectRatio: true,
      showCopyright: false, showNavigation: false, pan: { enabled: false }, zoom: { wheel: false, pinch: false }
    } : {
      boundingbox: keep ?? [view.x0, view.y1, view.x1, view.y0], axis: view.axes && !plan.origin, grid: view.grid, keepAspectRatio: view.equal,
      showCopyright: false, showNavigation: false, pan: { enabled: true, needTwoFingers: true }, zoom: { wheel: false, pinch: true },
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
    if (!view.d3) board.on('down', (e: Any) => this.click(e));
    const bb = board.getBoundingBox(), page = view.d3 ? { ...view, x0: bb[0], y1: bb[1], x1: bb[2], y0: bb[3] } : view; // (where things go on the board itself)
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
    let sliders = 0, series = 0;
    const num = (a: Arg): Any => ('num' in a ? a.num : 'expr' in a ? JXG.createFunction(a.expr, board, '') : 0);
    const coord = (a: Arg): Any => ('num' in a ? a.num : 'expr' in a ? a.expr : 0);
    const ref = (a: Arg) => made.get((a as { ref: string }).ref);
    const pick = () => SERIES[series++ % SERIES.length];
    const w = page.x1 - page.x0, h = page.y1 - page.y0;
    for (const op of plan.ops) {
      try {
        this.colour = '';
        const ctx = { num, coord, ref, pick, slot: () => sliders++, w, h, view: page, box: view };
        const e = solid && op.kind !== 'slider' ? this.create3(JXG, solid, op, ctx) : this.create(JXG, board, op, ctx);
        if (e) { this.colours.set(op.n, this.colour || css('--accent', '#8ab4ff')); made.set(op.name, e); if (op.named && !view.d3 && ['point', 'midpoint', 'intersect', 'glider'].includes(op.kind)) this.named.set(e, op.name); }
        if (e && op.look.name) legend.push([op.look.name, this.colour || css('--accent', '#8ab4ff')]);
        if (op.free && e && !this.locked) this.moves(e, op.name);
      } catch (err) { plan.problems.push({ n: op.n, message: String((err as Error).message ?? err) }); }
    }
    this.key.replaceChildren(...legend.map(([n, c]) => { const row = el('div', 'cm-figure-key-row'); el('span', 'cm-figure-swatch', row).style.background = c; row.append(n); return row; }));
    this.key.hidden = !view.legend || !legend.length;
    this.note.textContent = plan.problems.sort((a, b) => a.n - b.n).map((p) => `line ${p.n}: ${p.message}`).join('\n');
    this.note.hidden = !plan.problems.length;
    this.list.update(body, this.colours, plan.problems);
    this.fit();
  }

  /** The look of the 3D box: no white walls, quiet grid, the theme's colours. */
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
    this.colour = col;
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

  private create(JXG: Any, board: Any, op: Op, c: { num: (a: Arg) => Any; coord: (a: Arg) => Any; ref: (a: Arg) => Any; pick: () => string; slot: () => number; w: number; h: number; view: Figure['view'] }): Any {
    const { look } = op, a = op.args;
    const name = { name: op.named ? op.name : '', withLabel: look.label ?? op.named };
    const paint = (col: string) => (col === 'text' ? css('--text', '#ddd') : col === 'accent' ? css('--accent', '#8ab4ff') : col);
    // how it looks: its own colour, or the next in the series; then whatever the line asks for
    const style = (extra: Record<string, unknown> = {}, line = true) => {
      const col = look.color ? paint(look.color) : line ? c.pick() : undefined;
      if (col) this.colour = col;
      return {
        ...(col && { strokeColor: col, highlightStrokeColor: col }), ...extra,
        ...(look.fill && { fillColor: paint(look.fill), fillOpacity: 0.25 }), ...(look.dash && { dash: 2 }),
        ...(look.width && { strokeWidth: look.width }), ...(look.hidden && { visible: false })
      };
    };
    const pointStyle = () => { const col = look.color && paint(look.color); if (col) this.colour = col; return { ...name, size: look.size ?? 3, ...(col && { strokeColor: col, fillColor: col, highlightStrokeColor: col, highlightFillColor: col }), ...(look.hidden && { visible: false }) }; };
    const first = <T,>(r: T): T => (Array.isArray(r) ? r[0] : r); // (some constructions return the line and its helpers)
    switch (op.kind) {
      case 'point': return board.create('point', [c.coord(a[0]), c.coord(a[1])], { ...pointStyle(), fixed: !op.free || c.view.locked, face: 'o' });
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
        this.colour = col;
        // one marker per point is fine for a few hundred; more than that is drawn as a single curve of dots
        if (d.length <= 1000) { const g = d.map((_, i) => (i % 2 ? null : board.create('point', [d[i], d[i + 1]], { fixed: true, withLabel: false, size: look.size ?? 3, strokeColor: col, fillColor: col, highlightStrokeColor: col, highlightFillColor: col, ...(look.hidden && { visible: false }) }))).filter(Boolean); return g[0]; }
        const xs = d.filter((_, i) => i % 2 === 0), ys = d.filter((_, i) => i % 2 === 1);
        return board.create('curve', [xs, ys], { strokeColor: col, strokeWidth: (look.size ?? 3) * 2, lineCap: 'round', dash: 3 });
      }
      case 'plot': { const d = (a[0] as { pts: number[] }).pts; return board.create('curve', [d.filter((_, i) => i % 2 === 0), d.filter((_, i) => i % 2 === 1)], style({ strokeWidth: 2 })); }
      case 'bars': {
        const d = (a[0] as { pts: number[] }).pts, col = look.color ? paint(look.color) : c.pick();
        this.colour = col;
        const chart = board.create('chart', [d.filter((_, i) => i % 2 === 0), d.filter((_, i) => i % 2 === 1)], { chartStyle: 'bar', width: a[1] && 'num' in a[1] ? a[1].num : 0.8, colors: [col], fillOpacity: 0.55, strokeColor: col });
        return Array.isArray(chart) ? chart[0] : chart;
      }
      case 'fill': return board.create('integral', [[c.num(a[1]), c.num(a[2])], c.ref(a[0])], { ...(look.color && { color: paint(look.color) }), label: { visible: false }, withLabel: false, curveLeft: { visible: false }, curveRight: { visible: false }, baseLeft: { visible: false }, baseRight: { visible: false }, ...(look.hidden && { visible: false }) });
      case 'riemann': return board.create('riemannsum', [JXG.createFunction((a[0] as { expr: string }).expr, board, 'x'), c.num(a[1]), 'left', c.num(a[2]), c.num(a[3])], { ...style({}, false), fillOpacity: 0.3 });
      case 'slider': {
        const k = c.slot(), y = c.view.y1 - c.h * 0.07 * (k + 1), x = c.view.x0 + c.w * 0.06;
        const [lo, hi, at, step = 0] = a.map((v) => ('num' in v ? v.num : 0));
        return board.create('slider', [[x, y], [x + c.w * 0.25, y], [lo, at, hi]], { name: op.name, baseline: { strokeColor: css('--muted', '#889') }, highline: { strokeColor: css('--accent', '#8ab4ff') }, ...(step > 0 && { snapWidth: step }), visible: !op.hidden, withLabel: !op.hidden });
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
  get estimatedHeight() { return parseFigure(this.body).view.h; }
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
