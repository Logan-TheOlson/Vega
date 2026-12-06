<script lang="ts">
  import type { EditorView } from '@codemirror/view';
  import { onMount } from 'svelte';
  import {
    addMark, anchorField, currentMarks, cssColor, eraseMarksAt, markField, setAnchors, setMarks, type PlacedMark, type Spot
  } from './format/inkmarks';
  import {
    anchorAt, emptyInk, gesture, parseInk, resolveAnchor, resolveMark, round1, serializeInk, simplify, strokePath, touches,
    type Group, type InkDoc, type MarkKind, type Stroke
  } from './ink';

  /**
   * Pen ink over the note. Strokes belong to groups anchored to a line of the text (so they follow it), and a stroke that
   * is plainly an underline, a circle or a highlighter sweep over words becomes a mark on those words instead. The
   * editor keeps the places and the marks up to date (see `format/inkmarks`); this draws and records.
   */
  let { view, ink, active, tool, penColor, hlColor, onsave }: {
    view: EditorView;
    /** The saved ink to start from. */
    ink: string | undefined;
    /** Drawing is switched on; otherwise the ink is only shown. */
    active: boolean;
    tool: 'pen' | 'highlighter' | 'eraser';
    penColor: string;
    hlColor: string;
    onsave: (ink: string) => void;
  } = $props();

  const PEN_W = 2.2, HL_W = 14, ERASER = 9, GUTTER_MIN = 640;
  let groups = $state.raw<Group[]>([]);
  /** Bumped whenever the text or its layout moves, so the strokes are put against their lines again. */
  let tick = $state(0);
  let live = $state.raw<{ pts: number[]; color: string; w: number; hl: boolean } | null>(null);
  let el = $state<HTMLDivElement>();

  /** Where each attached group's line was at the last update, so ink whose line is deleted stays where it was. */
  const seen = new Map<string, number>();
  const yOf = (g: Group) => { const s = spotOf(g); return s ? view.lineBlockAt(s.from).top : (seen.get(g.id) ?? g.y); };
  export const moved = () => {
    for (const g of groups) { const s = spotOf(g); if (s) seen.set(g.id, view.lineBlockAt(s.from).top); }
    tick++;
    scheduleSave();
  };
  export const orphans = () => { tick; return groups.filter((g) => !spotOf(g)).length; };
  export const hasMargin = () => groups.some((g) => g.edge === 'r');

  // ---------- where things are ----------

  const scroller = () => view.scrollDOM;
  /** The top of the note's text, measured in the scroller's own (scrolling) space. */
  const docTop = () => view.documentTop - scroller().getBoundingClientRect().top + scroller().scrollTop;
  const column = () => ({ left: view.contentDOM.offsetLeft, right: view.contentDOM.offsetLeft + view.contentDOM.offsetWidth });
  const spotOf = (g: Group): Spot => view.state.field(anchorField).get(g.id) ?? null;
  /** Where a group's strokes are measured from. Without a line it stays where it was last seen. */
  function origin(g: Group) {
    void tick;
    const s = spotOf(g), c = column();
    return { x: g.edge === 'r' ? c.right : c.left, y: docTop() + yOf(g), orphan: !s };
  }
  const height = $derived((void tick, view.contentDOM.offsetTop + view.contentDOM.offsetHeight + 40));
  const gutterX = $derived((void tick, column().right));
  const wide = $derived((void tick, scroller().clientWidth >= GUTTER_MIN));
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
      return { ...g, anchor: s ? anchorAt(body, s.from) : g.anchor, y: round1(yOf(g)) };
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
      if (pos !== null) { const line = view.state.doc.lineAt(pos); spots.set(g.id, { from: line.from, to: line.to }); }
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
      const y = yOf(g), block = view.lineBlockAtHeight(y);
      spots.set(g.id, { from: block.from, to: block.to });
      const dy = y - block.top;
      return { ...g, y: block.top, strokes: g.strokes.map((s) => ({ ...s, pts: s.pts.map((v, i) => (i % 2 ? round1(v + dy) : v)) })) };
    });
    view.dispatch({ effects: setAnchors.of(spots) });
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
      scroller().scrollTop -= y - panning.y;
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
    } else {
      const block = view.lineBlockAtHeight(pts[1] - top);
      const edge = pts[0] > c.right && wide ? 'r' : 'l';
      const ox = edge === 'r' ? c.right : c.left, oy = top + block.top;
      const g: Group = {
        id: uid(), anchor: anchorAt(view.state.doc.toString(), block.from), edge, y: block.top,
        strokes: [{ color, w, ...(hl && { hl }), pts: pts.map((v, i) => round1(v - (i % 2 ? oy : ox))) }]
      };
      const spots = new Map(view.state.field(anchorField));
      spots.set(g.id, { from: block.from, to: block.to });
      view.dispatch({ effects: setAnchors.of(spots) });
      groups = [...groups, g];
      lastGroup = { id: g.id, t: performance.now() };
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
      .filter((g) => g.strokes.length);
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
    {#if active && wide}<line class="ink-rule" x1={gutterX} x2={gutterX} y1="0" y2={height} />{/if}
    {#each groups as g (g.id)}
      {@const o = origin(g)}
      <g transform="translate({o.x} {o.y})" class:orphan={o.orphan}>
        {#each g.strokes as s}
          <path d={strokePath(s.pts)} stroke={css(s)} stroke-width={s.w} class:hl={s.hl} />
        {/each}
      </g>
    {/each}
    {#if live}<path d={strokePath(live.pts)} stroke={cssColor(live.color)} stroke-width={live.w} class:hl={live.hl} />{/if}
  </svg>
</div>
