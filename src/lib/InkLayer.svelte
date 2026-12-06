<script lang="ts">
  import type { EditorView } from '@codemirror/view';
  import { onMount } from 'svelte';
  import type { NoteImages } from './format/image';
  import {
    addMark, anchorField, currentMarks, cssColor, eraseMarksAt, markField, setAnchors, setMarks, setWraps, type PlacedMark, type Spot
  } from './format/inkmarks';
  import {
    anchorAt, emptyInk, gesture, groupBox, parseInk, resolveAnchor, resolveMark, round1, serializeInk, shiftGroup, simplify, strokePath, touches,
    type Group, type InkDoc, type MarkKind, type Stroke, type Wrap
  } from './ink';

  /**
   * Pen ink over the note. Strokes belong to groups anchored to a line of the text (so they follow it), and a stroke that
   * is plainly an underline, a circle or a highlighter sweep over words becomes a mark on those words instead. The
   * editor keeps the places and the marks up to date (see `format/inkmarks`); this draws and records.
   */
  let { view, ink, active, tool, penColor, hlColor, onsave, images }: {
    view: EditorView;
    /** Where the floating pictures are stored and found. */
    images?: NoteImages;
    /** The saved ink to start from. */
    ink: string | undefined;
    /** Drawing is switched on; otherwise the ink is only shown. */
    active: boolean;
    tool: 'pen' | 'highlighter' | 'eraser';
    penColor: string;
    hlColor: string;
    onsave: (ink: string) => void;
  } = $props();

  const PEN_W = 2.2, HL_W = 14, ERASER = 9;
  let groups = $state.raw<Group[]>([]);
  /** Bumped whenever the text or its layout moves, so the strokes are put against their lines again. */
  let tick = $state(0);
  let live = $state.raw<{ pts: number[]; color: string; w: number; hl: boolean } | null>(null);
  let el = $state<HTMLDivElement>();

  /** Where each attached group was (from the top of the note) at the last update, so ink whose line is deleted stays where it was. */
  const seen = new Map<string, number>();
  const yOf = (g: Group) => { const s = spotOf(g); return s ? refOf(g, s).y - docTop() : (seen.get(g.id) ?? g.y); };
  export const moved = () => {
    for (const g of groups) { const s = spotOf(g); if (s) seen.set(g.id, refOf(g, s).y - docTop()); }
    tick++;
    scheduleSave();
  };
  export const orphans = () => { tick; return groups.filter((g) => !spotOf(g)).length; };

  // ---------- where things are ----------

  const scroller = () => view.scrollDOM;
  /** The top of the note's text, measured in the scroller's own (scrolling) space. */
  const docTop = () => view.documentTop - scroller().getBoundingClientRect().top + scroller().scrollTop;
  const column = () => ({ left: view.contentDOM.offsetLeft, right: view.contentDOM.offsetLeft + view.contentDOM.offsetWidth });
  const spotOf = (g: Group): Spot => view.state.field(anchorField).get(g.id) ?? null;
  /** The point a group's strokes are measured from: the word it hangs from (or, for older ink, the top of its line). */
  function refOf(g: Group, s: NonNullable<Spot>): { x: number; y: number } {
    const c = column();
    if (g.at !== undefined) {
      const box = view.coordsAtPos(s.at, -1);
      if (box) {
        const r = scroller().getBoundingClientRect();
        return { x: g.edge === 'r' ? c.right : box.left - r.left + scroller().scrollLeft, y: box.top - r.top + scroller().scrollTop };
      }
    }
    return { x: g.edge === 'r' ? c.right : c.left, y: docTop() + view.lineBlockAt(s.from).top };
  }
  /** Where a group's strokes are measured from. Without a line it stays where it was last seen. */
  function origin(g: Group) {
    void tick;
    const s = spotOf(g), c = column();
    if (s) return { ...refOf(g, s), orphan: false };
    return { x: g.edge === 'r' ? c.right : c.left, y: docTop() + yOf(g), orphan: true };
  }
  const height = $derived((void tick, view.contentDOM.offsetTop + view.contentDOM.offsetHeight + 40));
  const css = (s: Stroke) => cssColor(s.color);

  // ---------- history ----------

  let past: string[] = [];
  let future: string[] = [];
  let version = $state(0); // so the bar's undo/redo buttons notice
  export const undoable = () => (void version, past.length > 0);
  export const redoable = () => (void version, future.length > 0);
  const now = () => serializeInk(snapshot());
  function remember() {
    past.push(now());
    if (past.length > 60) past.shift();
    future = [];
    version++;
  }
  export function undo() {
    if (!past.length) return;
    future.push(now());
    load(past.pop()!);
    version++;
    scheduleSave();
  }
  export function redo() {
    if (!future.length) return;
    past.push(now());
    load(future.pop()!);
    version++;
    scheduleSave();
  }

  // ---------- saving and loading ----------

  function snapshot(): InkDoc {
    const body = view.state.doc.toString();
    const doc = emptyInk();
    doc.groups = groups.map((g) => {
      const s = spotOf(g);
      return { ...g, anchor: s ? anchorAt(body, s.from) : g.anchor, ...(g.at !== undefined && { at: s ? s.at - s.from : g.at }), y: round1(yOf(g)) };
    });
    doc.marks = currentMarks(view).map((m) => ({ ...m, text: body.slice(m.from, m.to) }));
    return doc;
  }
  let saved = '';
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 400);
  }
  function flush() {
    clearTimeout(saveTimer);
    if (!view.dom.isConnected) return;
    const s = now();
    if (s === saved) return;
    saved = s;
    onsave(s);
  }

  function load(json: string | undefined) {
    const doc = parseInk(json);
    const body = view.state.doc.toString();
    const spots = new Map<string, Spot>();
    groups = doc.groups.map((g) => {
      const pos = g.anchor ? resolveAnchor(body, g.anchor) : null;
      if (pos !== null) { const line = view.state.doc.lineAt(pos); spots.set(g.id, { from: line.from, to: line.to, at: line.from + Math.min(g.at ?? 0, line.length) }); }
      return g;
    });
    const marks: PlacedMark[] = [];
    for (const m of doc.marks) { const r = resolveMark(body, m); if (r) marks.push({ kind: m.kind, color: m.color, ...r }); }
    view.dispatch({ effects: [setAnchors.of(spots), setMarks.of(marks)] });
    tick++;
  }

  onMount(() => {
    view.scrollDOM.append(el!); // it lives inside the scrolling text, so it scrolls with it
    load(ink);
    saved = ink ?? '';
    return () => flush();
  });

  // The text cannot be typed into while drawing.
  $effect(() => {
    const on = active;
    view.contentDOM.inert = on;
    if (on) (document.activeElement as HTMLElement | null)?.blur?.();
    return () => { view.contentDOM.inert = false; };
  });

  /** Puts ink whose line was deleted on the line now at its place. */
  export function reattach() {
    remember();
    const spots = new Map(view.state.field(anchorField));
    groups = groups.map((g) => {
      if (spotOf(g)) return g;
      const was = origin(g), block = view.lineBlockAtHeight(yOf(g));
      const spot = { from: block.from, to: block.to, at: block.from };
      spots.set(g.id, spot);
      const moved = { ...g, at: 0 };
      const now = refOf(moved, spot);
      // the strokes stay where they are on the screen: measured from the new place they hang from
      return { ...shiftGroup(moved, was.x - now.x, was.y - now.y), y: block.top };
    });
    view.dispatch({ effects: setAnchors.of(spots) });
    tick++;
    scheduleSave();
  }

  // ---------- text wrapping, and picking a drawing ----------

  // The editor keeps the room free beside the drawings the text wraps around. It is worked out from where the drawing is now, so a
  // narrower window or a moved drawing changes it; and when the drawing is too wide to leave the text a sensible column (it
  // reaches past the middle) the text is left alone and the drawing simply hovers.
  let sentWraps = '';
  $effect(() => {
    void tick;
    const c = column(), width = c.right - c.left, m = new Map<string, Wrap>();
    for (const g of groups) {
      if (!g.wrap) continue;
      const b = boxOf(g), side = (b.x0 + b.x1) / 2 > (c.left + c.right) / 2 ? 'r' : 'l';
      const w = Math.round(side === 'r' ? c.right - b.x0 + 8 : b.x1 - c.left + 8);
      if (w > 0 && w <= width * 0.45) m.set(g.id, { side, w, rows: g.wrap.rows });
    }
    const key = JSON.stringify([...m]);
    if (key === sentWraps) return;
    sentWraps = key;
    view.dispatch({ effects: setWraps.of(m) });
  });

  let selected = $state<string | null>(null);
  const picked = $derived(groups.find((g) => g.id === selected));
  // the pictures' addresses, found once
  let urls = $state.raw<Record<string, string>>({});
  $effect(() => {
    for (const g of groups) {
      const src = g.img?.src;
      if (src && !(src in urls)) { urls = { ...urls, [src]: '' }; images?.url(src).then((u) => { if (u) urls = { ...urls, [src]: u }; }).catch(() => {}); }
    }
  });
  /** A picture while it is being resized. */
  let size = $state<{ id: string; w: number } | null>(null);
  const imgOf = (g: Group) => (g.img && size?.id === g.id ? { ...g.img, w: size.w, h: round1((size.w * g.img.h) / g.img.w) } : g.img);
  /** The box round a group, in the scroller's space. */
  function boxOf(g: Group) {
    const o = origin(g), b = groupBox({ strokes: g.strokes, img: imgOf(g) });
    return { x0: o.x + b.x0, y0: o.y + b.y0, x1: o.x + b.x1, y1: o.y + b.y1 };
  }

  /**
   * Makes the text wrap around a drawing (or stops it). The drawing is then measured from the start of its line and from
   * the side of the column it is on, so rewrapping the text beside it cannot move it.
   */
  function setWrap(id: string, on: boolean) {
    const g = groups.find((x) => x.id === id), s = g && spotOf(g);
    if (!g || !s) return;
    if (!on) { groups = groups.map((x) => (x === g ? { ...x, wrap: undefined } : x)); return; }
    const c = column(), b = boxOf(g), docY = docTop();
    const side = (b.x0 + b.x1) / 2 > (c.left + c.right) / 2 ? 'r' : 'l';
    const first = view.state.doc.lineAt(s.from).number;
    const last = view.state.doc.lineAt(view.lineBlockAtHeight(Math.max(b.y1 - docY, 0)).from).number;
    const wrap: Wrap = { side, w: Math.round(side === 'r' ? c.right - b.x0 + 8 : b.x1 - c.left + 8), rows: Math.max(1, last - first + 1) };
    // hang it from the line's start; the strokes stay where they are on the screen
    const was = origin(g), spot = { ...s, at: s.from };
    const moved: Group = { ...g, at: 0, edge: side, wrap };
    const spots = new Map(view.state.field(anchorField));
    spots.set(g.id, spot);
    view.dispatch({ effects: setAnchors.of(spots) });
    const now = refOf(moved, spot);
    groups = groups.map((x) => (x === g ? shiftGroup(moved, was.x - now.x, was.y - now.y) : x));
  }
  function toggleWrap() {
    if (!picked) return;
    remember();
    setWrap(picked.id, !picked.wrap);
    tick++;
    scheduleSave();
  }
  function remove() {
    if (!picked) return;
    remember();
    groups = groups.filter((g) => g !== picked);
    selected = null;
    scheduleSave();
  }
  function pick(id: string, e: PointerEvent) { e.stopPropagation(); selected = id; }
  $effect(() => {
    if (active) selected = null;
    const off = () => { selected = null; };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  });
  /** Whether a stroke begins on the text or close to it (a drawing that starts elsewhere has the text wrap around it). */
  function onText(x: number, y: number): boolean {
    for (const g of groups) if (g.img) { const b = boxOf(g); if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return true; }
    const c = client(x, y), pos = view.posAtCoords({ x: c.x, y: c.y }, false), line = view.state.doc.lineAt(pos);
    if (/^\s*!\[[^\]]*\]\([^)]*\)/.test(line.text)) { // a picture in the text counts as text: no room is kept for what is drawn on it
      const block = view.lineBlockAt(line.from), at = y - docTop();
      if (at >= block.top && at <= block.bottom) return true;
    }
    const box = line.length ? view.coordsAtPos(pos) : null;
    const lh = view.defaultLineHeight;
    return !!box && c.y > box.top - lh * 0.6 && c.y < box.bottom + lh * 0.6 && c.x < box.right + lh * 2;
  }

  // ---------- floating pictures ----------

  /** Puts a picture on the note, near the middle of what is on screen, at the right of the text with the text wrapping around it. */
  export async function addImage(file: File) {
    if (!images) return;
    const src = await images.save(file), u = await images.url(src);
    if (!u) return;
    const nat = await new Promise<{ w: number; h: number }>((done) => {
      const i = new Image();
      i.onload = () => done({ w: i.naturalWidth || 200, h: i.naturalHeight || 150 });
      i.onerror = () => done({ w: 200, h: 150 });
      i.src = u;
    });
    const c = column(), box = (scrollerOf() ?? scroller()).getBoundingClientRect();
    const w = Math.round(Math.min(nat.w, 240, (c.right - c.left) * 0.35)), h = Math.round((w * nat.h) / nat.w);
    const pos = view.posAtCoords({ x: box.left + 20, y: Math.min(Math.max(box.top + box.height / 2, 0), innerHeight - 40) }, false);
    const line = view.state.doc.lineAt(pos), spot = { from: line.from, to: line.to, at: line.from };
    const g: Group = { id: uid(), anchor: anchorAt(view.state.doc.toString(), line.from), at: 0, edge: 'l', y: 0, img: { src, x: c.right - c.left - w - 6, y: 0, w, h }, strokes: [] };
    g.y = round1(refOf(g, spot).y - docTop());
    remember();
    const spots = new Map(view.state.field(anchorField));
    spots.set(g.id, spot);
    view.dispatch({ effects: setAnchors.of(spots) });
    groups = [...groups, g];
    setWrap(g.id, true);
    selected = g.id;
    tick++;
    scheduleSave();
  }

  /** Dragging a picture: it follows the pointer, and hangs from the line it is dropped by. */
  let drag = $state<{ id: string; dx: number; dy: number } | null>(null);
  let grabbed: { x: number; y: number } | null = null;
  function grab(g: Group, e: PointerEvent) {
    pick(g.id, e);
    grabbed = { x: e.clientX, y: e.clientY };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }
  function dragMove(g: Group, e: PointerEvent) {
    if (!grabbed) return;
    const dx = e.clientX - grabbed.x, dy = e.clientY - grabbed.y;
    if (drag || Math.hypot(dx, dy) > 3) drag = { id: g.id, dx, dy };
  }
  function dragEnd(g: Group) {
    const d = drag;
    grabbed = null;
    drag = null;
    if (d && (d.dx || d.dy)) relocate(g.id, d.dx, d.dy);
  }
  function relocate(id: string, dx: number, dy: number) {
    const g = groups.find((x) => x.id === id);
    if (!g || !spotOf(g)) return;
    remember();
    const b = boxOf(g), o = origin(g);
    const pos = view.posAtCoords(client(b.x0 + dx, b.y0 + dy), false), line = view.state.doc.lineAt(pos);
    const spot = { from: line.from, to: line.to, at: line.from };
    const moved: Group = { ...g, anchor: anchorAt(view.state.doc.toString(), line.from), at: 0, edge: 'l' };
    const ref = refOf(moved, spot);
    const spots = new Map(view.state.field(anchorField));
    spots.set(id, spot);
    view.dispatch({ effects: setAnchors.of(spots) });
    groups = groups.map((x) => (x === g ? { ...shiftGroup(moved, o.x + dx - ref.x, o.y + dy - ref.y), y: round1(ref.y - docTop()) } : x));
    if (g.wrap) setWrap(id, true);
    tick++;
    scheduleSave();
  }
  /** The corner handle sets the width (the height follows). */
  let sizing: { x: number; w: number } | null = null;
  function sizeStart(g: Group, e: PointerEvent) {
    e.stopPropagation();
    sizing = { x: e.clientX, w: g.img!.w };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }
  function sizeMove(g: Group, e: PointerEvent) {
    if (sizing) size = { id: g.id, w: Math.round(Math.min(Math.max(80, column().right - column().left), Math.max(40, sizing.w + e.clientX - sizing.x))) };
  }
  function sizeEnd(g: Group) {
    const done = size;
    sizing = null;
    size = null;
    if (!done || !g.img) return;
    remember();
    const img = { ...g.img, w: done.w, h: round1((done.w * g.img.h) / g.img.w) };
    groups = groups.map((x) => (x === g ? { ...x, img } : x));
    if (g.wrap) setWrap(g.id, true);
    tick++;
    scheduleSave();
  }

  // ---------- drawing ----------

  /** Pointer position in the scroller's space. */
  function at(e: PointerEvent): [number, number] {
    const r = scroller().getBoundingClientRect();
    return [round1(e.clientX - r.left + scroller().scrollLeft), round1(e.clientY - r.top + scroller().scrollTop)];
  }
  const client = (x: number, y: number) => {
    const r = scroller().getBoundingClientRect();
    return { x: x + r.left - scroller().scrollLeft, y: y + r.top - scroller().scrollTop };
  };

  /** What scrolls the note up and down: the editor itself, or (when it is as tall as its text) the panel around it. */
  function scrollerOf(): HTMLElement | null {
    for (let n: HTMLElement | null = scroller(); n; n = n.parentElement) {
      const o = getComputedStyle(n).overflowY;
      if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
    }
    return null;
  }
  const pointers = new Map<number, [number, number]>();
  let penSeen = false;
  let drawing: { id: number; pts: number[] } | null = null;
  let panning: { x: number; y: number } | null = null;
  let lastGroup: { id: string; t: number } | null = null;
  let erased = false;

  function down(e: PointerEvent) {
    if (!active || e.button > 0) return;
    if (e.pointerType === 'pen') penSeen = true;
    el?.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    e.preventDefault();
    // A second finger scrolls instead (and a finger does nothing but scroll once a pen has been used).
    if (pointers.size > 1 || (e.pointerType === 'touch' && penSeen)) { drawing = null; live = null; startPan(); return; }
    const [x, y] = at(e);
    drawing = { id: e.pointerId, pts: [x, y] };
    erased = false;
    if (tool === 'eraser') erase(x, y);
    else live = { pts: [x, y], color: tool === 'pen' ? penColor : hlColor, w: tool === 'pen' ? PEN_W : HL_W, hl: tool === 'highlighter' };
  }
  function startPan() {
    const p = [...pointers.values()];
    panning = { x: p.reduce((s, q) => s + q[0], 0) / p.length, y: p.reduce((s, q) => s + q[1], 0) / p.length };
  }
  function move(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (panning) {
      const p = [...pointers.values()], x = p.reduce((s, q) => s + q[0], 0) / p.length, y = p.reduce((s, q) => s + q[1], 0) / p.length;
      (scrollerOf() ?? scroller()).scrollTop -= y - panning.y;
      scroller().scrollLeft -= x - panning.x;
      panning = { x, y };
      return;
    }
    if (!drawing || drawing.id !== e.pointerId) return;
    for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const [x, y] = at(c);
      const n = drawing.pts.length;
      if (Math.hypot(x - drawing.pts[n - 2], y - drawing.pts[n - 1]) < 1.2) continue;
      drawing.pts.push(x, y);
      if (tool === 'eraser') erase(x, y);
    }
    if (live) live = { ...live, pts: drawing.pts.slice() };
  }
  function up(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (panning) { if (pointers.size < 2) panning = null; if (pointers.size) startPan(); return; }
    if (!drawing || drawing.id !== e.pointerId) return;
    const pts = drawing.pts;
    drawing = null;
    const was = live;
    live = null;
    if (tool === 'eraser' || !was) { flush(); scheduleSave(); return; }
    finish(pts, was.color, was.w, was.hl);
  }
  function cancel(e: PointerEvent) { pointers.delete(e.pointerId); drawing = null; live = null; panning = null; }

  /** Which text a stroke is over, in line height terms; null when it is not over text. */
  function lineAt(x: number, y: number): { pos: number; top: number; bottom: number; left: number } | null {
    const c = client(x, y);
    const pos = view.posAtCoords({ x: c.x, y: c.y }, false);
    const box = view.coordsAtPos(pos);
    if (!box) return null;
    const r = scroller().getBoundingClientRect();
    return { pos, top: box.top - r.top + scroller().scrollTop, bottom: box.bottom - r.top + scroller().scrollTop, left: box.left };
  }
  /** The marked range for a stroke, if it is plainly one; null leaves it as a drawing. */
  function asMark(pts: number[], highlighter: boolean): { kind: MarkKind; from: number; to: number } | null {
    const lh = view.defaultLineHeight;
    const g = gesture(pts, lh, highlighter);
    if (!g) return null;
    const { x0, y0, x1, y1 } = g.box, doc = view.state.doc;
    let from: number, to: number, kind: MarkKind;
    if (g.kind === 'underline') {
      // just under the words: the line whose bottom the stroke sits on
      const top = lineAt(x0, y0 - lh * 0.55), end = lineAt(x1, y0 - lh * 0.55);
      if (!top || !end || Math.abs(top.top - end.top) > 2 || y0 < top.bottom - lh * 0.45 || y0 > top.bottom + lh * 0.6) return null;
      from = top.pos; to = end.pos; kind = 'ul';
    } else if (g.kind === 'loop') {
      const mid = (y0 + y1) / 2, a = lineAt(x0 + 4, mid), b = lineAt(x1 - 4, mid);
      if (!a || !b || Math.abs(a.top - b.top) > 2 || mid < a.top - lh * 0.3 || mid > a.bottom + lh * 0.3) return null;
      from = a.pos; to = b.pos; kind = 'circle';
    } else {
      const a = lineAt(pts[0], pts[1]), b = lineAt(pts[pts.length - 2], pts[pts.length - 1]);
      if (!a || !b || pts[1] < a.top - lh * 0.4 || pts[1] > a.bottom + lh * 0.4) return null;
      from = Math.min(a.pos, b.pos); to = Math.max(a.pos, b.pos); kind = 'hl';
    }
    // not the spaces at either end
    const text = doc.sliceString(from, to);
    from += text.length - text.trimStart().length;
    to -= text.length - text.trimEnd().length;
    if (to <= from) return null;
    // whole words, as a hand-drawn line never stops exactly on a letter
    const a = view.state.wordAt(from), b = view.state.wordAt(to - 1);
    return { kind, from: a ? Math.min(from, a.from) : from, to: b ? Math.max(to, b.to) : to };
  }

  const uid = () => crypto.randomUUID();
  function finish(raw: number[], color: string, w: number, hl: boolean) {
    const pts = simplify(raw);
    const mark = asMark(pts, hl);
    if (mark) {
      remember();
      view.dispatch({ effects: addMark.of({ ...mark, color }) });
      scheduleSave();
      return;
    }
    remember();
    const c = column(), top = docTop();
    // joins the group of the stroke before it when that was a moment ago (an arrow is a few strokes)
    const prev = lastGroup && performance.now() - lastGroup.t < 2500 ? groups.find((g) => g.id === lastGroup!.id) : undefined;
    if (prev && spotOf(prev)) {
      const o = origin(prev);
      groups = groups.map((g) => (g === prev ? { ...g, strokes: [...g.strokes, { color, w, ...(hl && { hl }), pts: pts.map((v, i) => round1(v - (i % 2 ? o.y : o.x))) }] } : g));
      lastGroup = { id: prev.id, t: performance.now() };
      if (prev.wrap) setWrap(prev.id, true);
    } else {
      // hangs from the word nearest where it starts (past the end of a line: the end of that line)
      const pos = view.posAtCoords(client(pts[0], pts[1]), false), line = view.state.doc.lineAt(pos);
      const g: Group = { id: uid(), anchor: anchorAt(view.state.doc.toString(), line.from), edge: 'l', at: pos - line.from, y: 0, strokes: [] };
      const spot = { from: line.from, to: line.to, at: pos };
      const ref = refOf(g, spot);
      g.y = round1(ref.y - top);
      g.strokes = [{ color, w, ...(hl && { hl }), pts: pts.map((v, i) => round1(v - (i % 2 ? ref.y : ref.x))) }];
      const spots = new Map(view.state.field(anchorField));
      spots.set(g.id, spot);
      view.dispatch({ effects: setAnchors.of(spots) });
      groups = [...groups, g];
      lastGroup = { id: g.id, t: performance.now() };
      if (!onText(pts[0], pts[1])) setWrap(g.id, true);
    }
    tick++;
    scheduleSave();
  }

  function erase(x: number, y: number) {
    let changed = false;
    const next = groups
      .map((g) => {
        const o = origin(g), lx = x - o.x, ly = y - o.y;
        const kept = g.strokes.filter((s) => !touches(s, lx, ly, ERASER));
        if (kept.length === g.strokes.length) return g;
        changed = true;
        return { ...g, strokes: kept };
      })
      .filter((g) => g.strokes.length || g.img);
    const c = client(x, y), pos = view.posAtCoords({ x: c.x, y: c.y });
    let overMark = false;
    if (pos !== null) view.state.field(markField).between(pos, pos, () => { overMark = true; });
    if (!changed && !overMark) return;
    if (!erased) { remember(); erased = true; }
    if (changed) groups = next;
    if (overMark && pos !== null) view.dispatch({ effects: eraseMarksAt.of(pos) });
    scheduleSave();
  }
</script>

<div class="ink-layer" class:on={active} class:eraser={tool === 'eraser'} bind:this={el} style:height="{height}px"
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} role="presentation">
  <svg width="100%" {height} aria-hidden="true">
    {#each groups as g (g.id)}
      {@const o = origin(g)}
      {@const im = imgOf(g)}
      <g transform="translate({o.x + (drag?.id === g.id ? drag.dx : 0)} {o.y + (drag?.id === g.id ? drag.dy : 0)})" class:orphan={o.orphan}>
        {#if im}
          {#if urls[im.src]}<image href={urls[im.src]} x={im.x} y={im.y} width={im.w} height={im.h} preserveAspectRatio="none" />{:else}<rect class="ink-missing" x={im.x} y={im.y} width={im.w} height={im.h} />{/if}
          <rect class="hit" role="presentation" x={im.x} y={im.y} width={im.w} height={im.h} onpointerdown={(e) => grab(g, e)} onpointermove={(e) => dragMove(g, e)} onpointerup={() => dragEnd(g)} onpointercancel={() => { grabbed = null; drag = null; }} />
        {/if}
        {#each g.strokes as s}
          <path d={strokePath(s.pts)} stroke={css(s)} stroke-width={s.w} class:hl={s.hl} />
          <path class="hit" role="presentation" d={strokePath(s.pts)} stroke-width={Math.max(s.w, 16)} onpointerdown={(e) => pick(g.id, e)} />
        {/each}
      </g>
    {/each}
    {#if picked && !active}{@const b = boxOf(picked)}
      {@const dd = drag?.id === picked.id ? drag : null}
      <rect class="ink-sel" x={b.x0 - 4 + (dd?.dx ?? 0)} y={b.y0 - 4 + (dd?.dy ?? 0)} width={b.x1 - b.x0 + 8} height={b.y1 - b.y0 + 8} rx="6" />
      {#if picked.img}
        <circle class="ink-handle" role="presentation" cx={b.x1 + 4 + (dd?.dx ?? 0)} cy={b.y1 + 4 + (dd?.dy ?? 0)} r="6" onpointerdown={(e) => sizeStart(picked, e)} onpointermove={(e) => sizeMove(picked, e)} onpointerup={() => sizeEnd(picked)} />
      {/if}
    {/if}
    {#if live}<path d={strokePath(live.pts)} stroke={cssColor(live.color)} stroke-width={live.w} class:hl={live.hl} />{/if}
  </svg>
  {#if picked && !active}{@const b = boxOf(picked)}
    <div class="ink-pick" style:left="{Math.max(0, b.x0)}px" style:top="{Math.max(0, b.y0 - 38)}px" onpointerdown={(e) => e.stopPropagation()} role="toolbar" tabindex="-1">
      <button type="button" class="tb" class:on={!!picked.wrap} aria-pressed={!!picked.wrap} title="Text wraps around this" aria-label="Text wraps around this" onclick={toggleWrap}>
        <svg viewBox="0 0 24 24" width="16" height="16"><path d="M3 5h8M3 9h8M3 13h8M3 17h18M15 5h6v8h-6z" /></svg>
      </button>
      <button type="button" class="tb" title="Delete drawing" aria-label="Delete drawing" onclick={remove}>
        <svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg>
      </button>
    </div>
  {/if}
</div>
