import { StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { findFigures, movePoint, niceStep, parseFigure, withLocked, type Figure } from '../figure';
import { describe } from './figureinfo';
import { FigureList } from './figurelist';
import { addDragged, addPoint, TOOLS, type ToolId } from '../figuretools';
import { planFigure, type Arg, type Op } from '../figurebuild';
import { focusState } from './focus';
import { addPinchTarget } from './pinch';
import { ownsScroll } from './scroll';
import { el } from './dom';
import { applyTheme, css, loadLibrary, look3, SERIES, type JBoard, type JEl, type JLib, type JSolid } from './figurelib';
import { LOCK, palette, zoomBar } from './figurebar';
import { make2d, make3d, type Ctx, type SliderMade } from './figuremake';

/**
 * Figure blocks (see `figure.ts`) drawn as a board in the note: graphs, geometry, things to move. Points with plain numbers
 * can be dragged, which rewrites their line. While the cursor is in the block it shows its commands, with the board below
 * following as they are typed. The plotting library is only loaded when a note has a figure.
 */
type Any = any; // (the library's objects are only loosely typed; see figurelib.ts for what is known of them)

/** What the fit-to-everything button leaves out: functions (they go on forever) and what is made from them, and the sliders. */
const SKIP_FIT = new Set(['functiongraph', 'surface', 'fill', 'riemann', 'slider', 'perpendicular', 'parallel', 'bisector', 'arc', 'ellipse', 'angle']);
const boards = new Set<FigureBoard>();
let listShown = true; // the list beside figures, for all of them
if (typeof document !== 'undefined') {
  // a new theme: the colors are chosen when a board is made, so make them again
  let wait: ReturnType<typeof setTimeout> | undefined;
  new MutationObserver(() => { clearTimeout(wait); wait = setTimeout(() => boards.forEach((b) => b.rebuild(true)), 100); }).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
}

/** One figure on screen. The widget keeps it (and its zoom and position) alive while the text changes. */
class FigureBoard {
  readonly dom = el('div', 'cm-figure');
  private main = el('div', 'cm-figure-main', this.dom);
  private box = el('div', 'cm-figure-box', this.main);
  private key = el('div', 'cm-figure-key', this.main);
  private list = new FigureList((c) => this.write(c));
  private sliderDefs: SliderMade[] = [];
  private sliderValues = new Map<string, number>(); // where each slider was left (kept as the figure is drawn again)
  private items: { kind: string; el: JEl; pts?: number[] }[] = []; // what is drawn, for fitting the view to it
  private colors = new Map<number, string>(); // each line's color, for the list
  private note = el('div', 'cm-figure-problems', this.dom);
  private board!: JBoard;
  private shown = '';        // the text the board was last made from
  private written: string | null = null; // the text this board wrote itself (so it is not made again)
  private later: ReturnType<typeof setTimeout> | undefined;
  private resizer: ResizeObserver;
  private gone = false;
  private solid: JSolid | null = null;
  private color = ''; // the color the object being made was given (for the legend)
  private tool: ToolId | null = null; // the palette's tool in use, and the points picked so far for it
  private named = new Map<JEl, string>(); // the points on the board, by the name of their line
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
      // a touchpad sends many wheel events a frame: they add up and the view moves once a frame
      const side = e.shiftKey && !e.deltaX;
      this.panBy.x += side ? e.deltaY : e.deltaX; this.panBy.y += side ? 0 : e.deltaY;
      if (!this.panFrame) this.panFrame = requestAnimationFrame(() => {
        this.panFrame = 0;
        const { x, y } = this.panBy, o = this.board?.origin.scrCoords;
        this.panBy = { x: 0, y: 0 };
        if (o) this.board.moveOrigin(o[1] - x, o[2] - y);
      });
    }, { passive: false });
    const tools = palette(this.main, { tool: (id) => this.use(id), toggleList: () => { listShown = !listShown; boards.forEach((b) => b.dom.classList.toggle('no-list', !listShown)); } });
    const zoom = zoomBar(this.main, {
      center: () => this.board && this.center(), zoomOut: () => this.board?.zoomOut(), zoomIn: () => this.board?.zoomIn(), fitAll: () => this.board && this.fitAll(),
      home: () => { const v = this.home; if (v && this.board) this.board.setBoundingBox(this.homeBox(v), false); },
      lock: () => this.write((b) => withLocked(b, !this.locked))
    });
    this.bar = tools.bar; this.mark = tools.mark; this.zoom = zoom.bar; this.lockButton = zoom.lock;
    this.unpinch = addPinchTarget(this);
    boards.add(this);
    this.rebuild();
  }
  private panBy = { x: 0, y: 0 };
  private panFrame = 0;
  private unpinch: () => void;
  destroy() { this.gone = true; clearTimeout(this.later); this.resizer.disconnect(); window.removeEventListener('resize', this.onResize); this.unpinch(); boards.delete(this); this.free(); }

  private use(tool: ToolId | null) {
    this.tool = tool; this.drag = null;
    this.mark(tool);
    this.box.style.cursor = tool ? 'crosshair' : '';
    this.rebuild(true); // (points hold still while a tool is in hand, and the board does not pan)
  }
  private mark: (tool: ToolId | null) => void = () => {};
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
      else if (kind === 'circle') { const r = el.Radius(), c = el.center!; add(c.X() - r, c.Y() - r); add(c.X() + r, c.Y() + r); }
      else if (kind === 'polygon') el.vertices?.forEach((v) => add(v.X(), v.Y()));
      else if (kind === 'curve') el.points?.forEach((p) => add(p.usrCoords[1], p.usrCoords[2]));
      else add(el.X(), el.Y());
    }
    if (!Number.isFinite(x0)) { const v = this.home; if (v) this.board.setBoundingBox(this.homeBox(v), false); return; }
    const pad = (a: number, b: number) => ((b - a) > 0 ? (b - a) * 0.1 : 1);
    const px = pad(x0, x1), py = pad(y0, y1);
    x0 -= px; x1 += px; y0 -= py; y1 += py;
    const { w, h } = this.sizes(), has = (c: string) => this.dom.classList.contains(c);
    const left = (!has('no-list') && !has('locked')) || has('has-sliders') ? 346 : 0, room = Math.max(60, w - left); // (the list covers the left of the board)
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
    const [x, y] = new this.JXG!.Coords(this.JXG!.COORDS_BY_SCREEN, this.board.getMousePosition(e, 0), this.board).usrCoords.slice(1);
    const under = this.board.getAllObjectsUnderMouse(e).find((o) => this.named.has(o));
    return { x, y, hit: under && this.named.get(under) };
  }
  private drag: { from: { x: number; y: number; hit?: string }; temp: JEl[] } | null = null;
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
    b.setPosition(this.JXG!.COORDS_BY_USER, [to.x, to.y]);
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

  private JXG?: JLib;
  private free() { if (this.board) { this.JXG?.JSXGraph.freeBoard(this.board); this.board = null as unknown as JBoard; } }

  /** Draws the board from the text (`force`: even if what the text draws has not changed, as after a new theme). */
  rebuild(force = false) {
    clearTimeout(this.later);
    const body = this.body, fig = parseFigure(body);
    loadLibrary().then((JXG) => {
      if (this.gone || body !== this.body) return;
      this.JXG = JXG;
      this.draw(JXG, body, fig, force);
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

  /** What was last drawn, so that a change to the text that draws nothing new (a note, a group heading, a line moved) is not drawn again. */
  private state?: { sig: string; ops: Op[]; color: Map<number, string>; lines: { i: number; el: JEl }[]; made: Map<string, JEl>; errors: Map<number, string> };
  private slide?: (name: string, value: number) => void;
  private info?: () => void;
  private showProblems(problems: { n: number; message: string }[]) {
    this.note.textContent = [...problems].sort((a, b) => a.n - b.n).map((p) => `line ${p.n}: ${p.message}`).join('\n');
    this.note.hidden = !problems.length;
  }
  /** The same drawing under a new text: only the line numbers moved. */
  private retarget(body: string, plan: ReturnType<typeof planFigure>) {
    const st = this.state!, renum = new Map(st.ops.map((o, i) => [o.n, plan.ops[i].n]));
    st.ops = plan.ops;
    this.shown = body;
    this.colors = new Map([...st.color].map(([i, c]) => [plan.ops[i].n, c]));
    for (const d of this.sliderDefs) d.n = renum.get(d.n) ?? d.n;
    const problems = [...plan.problems, ...[...st.errors].map(([i, message]) => ({ n: plan.ops[i].n, message }))];
    this.showProblems(problems);
    this.list.setSliders(this.sliderDefs, this.slide!);
    this.list.update(body, this.colors, problems, new Map(plan.ops.map((o) => [o.n, o.kind])));
    this.info?.();
  }

  private draw(JXG: JLib, body: string, fig: Figure, force: boolean) {
    const plan = planFigure(fig), view = plan.view;
    const sig = JSON.stringify([view, plan.origin, plan.ops.map(({ n: _n, ...o }) => o)]);
    if (this.board && this.state && !force && this.state.sig === sig) return this.retarget(body, plan);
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
    const solid = view.d3 ? board.create('view3d', [[-5.5, -5.5], [11, 11], [[view.x0, view.x1], [view.y0, view.y1], [view.z0, view.z1]]], look3()) : null;
    this.solid = solid;
    if (solid && turn) { solid.az_slide.setValue(turn[0]); solid.el_slide.setValue(turn[1]); }
    if (view.axes && plan.origin) {
      // axes at the left and bottom, with their labels, as on a plot of data
      const [ox, oy] = plan.origin, sx = niceStep(view.x1 - view.x0), sy = niceStep(view.y1 - view.y0, 5);
      const ticks = (d: number) => ({ ticksDistance: d, insertTicks: false, minorTicks: 0 });
      board.create('axis', [[ox, oy], [ox + 1, oy]], { withLabel: !!view.xlabel, name: view.xlabel, label: { position: 'rt', offset: [-4, 14], anchorX: 'right', strokeColor: css('--muted', '#889') }, ticks: ticks(sx) });
      board.create('axis', [[ox, oy], [ox, oy + 1]], { withLabel: !!view.ylabel, name: view.ylabel, label: { position: 'rt', offset: [10, -4], strokeColor: css('--muted', '#889') }, ticks: ticks(sy) });
      for (const g of board.objectsList.filter((o) => o.elType === 'grid')) g.setAttribute({ majorStep: [sx, sy], minorElements: 0 });
    }
    if (view.title) board.create('text', [(page.x0 + page.x1) / 2, page.y1 - (page.y1 - page.y0) * 0.05, view.title], { anchorX: 'middle', fontSize: 16, fixed: true, cssStyle: 'font-weight:600' });
    const legend: [string, string][] = [];
    const made = new Map<string, JEl>();
    let series = 0;
    const st: NonNullable<FigureBoard['state']> = { sig, ops: plan.ops, color: new Map(), lines: [], made, errors: new Map() };
    this.state = st;
    const num = (a: Arg): Any => ('num' in a ? a.num : 'expr' in a ? JXG.createFunction(a.expr, board, '') : 0);
    const coord = (a: Arg): Any => ('num' in a ? a.num : 'expr' in a ? (/^[A-Za-z_]\w*$/.test(a.expr) ? `Value(${a.expr})` : a.expr) : 0); // a bare name would be the slider itself, not its value
    const ref = (a: Arg) => made.get((a as { ref: string }).ref);
    const pick = () => SERIES[series++ % SERIES.length];
    const ctx: Ctx = {
      JXG, num, coord, ref, pick, view, frozen: view.locked || !!this.tool,
      color: (c) => (this.color = c), saved: (name) => this.sliderValues.get(name), slider: (d) => this.sliderDefs.push(d)
    };
    for (const [i, op] of plan.ops.entries()) {
      try {
        this.color = '';
        const e = solid && op.kind !== 'slider' ? make3d(solid, op, ctx) : make2d(board, op, ctx);
        if (e && !SKIP_FIT.has(op.kind)) this.items.push({ kind: op.kind, el: e, pts: (op.args[0] as { pts?: number[] } | undefined)?.pts });
        if (e) st.lines.push({ i, el: e });
        if (e) { st.color.set(i, this.color || css('--accent', '#8ab4ff')); this.colors.set(op.n, this.color || css('--accent', '#8ab4ff')); made.set(op.name, e); if (op.named && !view.d3 && ['point', 'midpoint', 'intersect', 'glider'].includes(op.kind)) this.named.set(e, op.name); }
        if (e && op.look.name) legend.push([op.look.name, this.color || css('--accent', '#8ab4ff')]);
        if (op.free && e && !this.locked) this.moves(e, op.name);
      } catch (err) { const message = String((err as Error).message ?? err); st.errors.set(i, message); plan.problems.push({ n: op.n, message }); }
    }
    this.key.replaceChildren(...legend.map(([n, c]) => { const row = el('div', 'cm-figure-key-row'); el('span', 'cm-figure-swatch', row).style.background = c; row.append(n); return row; }));
    this.key.hidden = !view.legend || !legend.length;
    this.showProblems(plan.problems);
    let moving = false;
    this.slide = (name, v) => {
      const d = this.sliderDefs.find((x) => x.name === name);
      if (!d || this.board !== board) return;
      this.sliderValues.set(name, v);
      d.sl.setValue(v);
      if (!moving) { moving = true; requestAnimationFrame(() => { moving = false; if (this.board === board) board.update(); }); } // (once a frame, however fast the slider is moved)
    };
    this.list.setSliders(this.sliderDefs, this.slide);
    const info = (this.info = () => this.list.setInfo(new Map(st.lines.map(({ i, el }) => [st.ops[i].n, describe(st.ops[i], el, made)]))));
    let pending = false;
    info();
    board.on('update', () => { if (!pending) { pending = true; requestAnimationFrame(() => { pending = false; if (this.board === board) info(); }); } }); // (as things are dragged)
    this.dom.classList.toggle('has-sliders', this.sliderDefs.length > 0);
    this.list.update(body, this.colors, plan.problems, new Map(plan.ops.map((o) => [o.n, o.kind])));
    requestAnimationFrame(() => this.board === board && this.arrowColors(board)); // (the markers are made as the board is first drawn)
    this.fit();
  }

  /** Arrowheads (axes, vectors) take their line's color; the markers' `context-stroke` is not understood by every webview, which draws them black. */
  private arrowColors(board: JBoard) {
    for (const o of board.objectsList) {
      const color = o.visProp?.strokecolor;
      if (!color || !(o.visProp.lastarrow || o.visProp.firstarrow || o.elType === 'axis')) continue;
      for (const m of this.box.querySelectorAll(`marker[id*="_${o.id}Triangle"], marker[id*="_${o.id}Arrow"]`)) { m.setAttribute('fill', color); m.setAttribute('stroke', color); }
    }
  }

  /** A free point was moved: its line says where it is now. */
  private moves(point: JEl, name: string) {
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
