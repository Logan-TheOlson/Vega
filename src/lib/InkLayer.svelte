<script lang="ts">
  import type { EditorView } from '@codemirror/view';
  import { onMount } from 'svelte';
  import { addMark, currentMarks, cssColor, eraseMarksAt, markField, setMarks, type PlacedMark } from './format/inkmarks';
  import { emptyInk, gesture, parseInk, resolveMark, serializeInk, type MarkKind } from './ink';
  import { round1, simplify, strokePath } from './strokes';

  /**
   * Marking up the note with the pen: a stroke that is plainly an underline, a loop (a box) or a highlighter sweep over words
   * becomes a mark on those words (the editor keeps them in place as the text changes, see `format/inkmarks`); anything
   * else fades away. Free drawing is done in sketch blocks.
   */
  let { view, ink, active, tool, penColor, hlColor, onsave }: {
    view: EditorView;
    /** The saved marks to start from. */
    ink: string | undefined;
    /** Marking is switched on; otherwise the marks are only shown. */
    active: boolean;
    tool: 'pen' | 'highlighter' | 'eraser';
    penColor: string;
    hlColor: string;
    onsave: (ink: string) => void;
  } = $props();

  const PEN_W = 2.2, HL_W = 14;
  let live = $state.raw<{ pts: number[]; color: string; w: number; hl: boolean } | null>(null);
  let el = $state<HTMLDivElement>();
  let height = $state(0);

  /** The text changed: the marks moved with it. */
  export const moved = () => scheduleSave();

  const scroller = () => view.scrollDOM;

  // ---------- history ----------

  let past: string[] = [];
  let future: string[] = [];
  let version = $state(0); // so the bar's undo/redo buttons notice
  export const undoable = () => (void version, past.length > 0);
  export const redoable = () => (void version, future.length > 0);
  function now() {
    const body = view.state.doc.toString(), doc = emptyInk();
    doc.marks = currentMarks(view).map((m) => ({ ...m, text: body.slice(m.from, m.to) }));
    return serializeInk(doc);
  }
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
    const body = view.state.doc.toString(), marks: PlacedMark[] = [];
    for (const m of parseInk(json).marks) { const r = resolveMark(body, m); if (r) marks.push({ kind: m.kind, color: m.color, ...r }); }
    view.dispatch({ effects: setMarks.of(marks) });
  }

  onMount(() => {
    view.scrollDOM.append(el!); // it lives inside the scrolling text, so it scrolls with it
    load(ink);
    saved = now(); // a note that held free drawings is saved again without them
    if ((ink ?? '') !== saved) onsave(saved);
    const size = () => (height = view.contentDOM.offsetTop + view.contentDOM.offsetHeight + 40);
    size();
    const watch = new ResizeObserver(() => requestAnimationFrame(size));
    watch.observe(view.contentDOM);
    return () => { watch.disconnect(); flush(); };
  });

  // The text cannot be typed into while marking.
  $effect(() => {
    const on = active;
    view.contentDOM.inert = on;
    if (on) (document.activeElement as HTMLElement | null)?.blur?.();
    return () => { view.contentDOM.inert = false; };
  });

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
    finish(pts, was.color, was.hl);
  }
  function cancel(e: PointerEvent) { pointers.delete(e.pointerId); drawing = null; live = null; panning = null; }

  /** Which text a stroke is over, in line height terms; null when it is not over text. */
  function lineAt(x: number, y: number): { pos: number; top: number; bottom: number } | null {
    const c = client(x, y);
    const pos = view.posAtCoords({ x: c.x, y: c.y }, false);
    const box = view.coordsAtPos(pos);
    if (!box) return null;
    const r = scroller().getBoundingClientRect();
    return { pos, top: box.top - r.top + scroller().scrollTop, bottom: box.bottom - r.top + scroller().scrollTop };
  }
  /** The marked range for a stroke, if it is plainly one; null leaves it as nothing. */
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
      from = a.pos; to = b.pos; kind = 'box';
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

  function finish(raw: number[], color: string, hl: boolean) {
    const mark = asMark(simplify(raw), hl);
    if (!mark) return;
    remember();
    view.dispatch({ effects: addMark.of({ ...mark, color }) });
    scheduleSave();
  }

  function erase(x: number, y: number) {
    const c = client(x, y), pos = view.posAtCoords({ x: c.x, y: c.y });
    if (pos === null) return;
    let overMark = false;
    view.state.field(markField).between(pos, pos, () => { overMark = true; });
    if (!overMark) return;
    if (!erased) { remember(); erased = true; }
    view.dispatch({ effects: eraseMarksAt.of(pos) });
    scheduleSave();
  }
</script>

<div class="ink-layer" class:on={active} class:eraser={tool === 'eraser'} bind:this={el} style:height="{height}px"
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} role="presentation">
  <svg width="100%" {height} aria-hidden="true">
    {#if live}<path d={strokePath(live.pts)} stroke={cssColor(live.color)} stroke-width={live.w} class:hl={live.hl} />{/if}
  </svg>
</div>
