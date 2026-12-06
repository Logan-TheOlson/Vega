/**
 * Marks on a note's text (highlight, underline, box), drawn with the pen over the words, and the strokes the pen makes.
 * Pure: it knows nothing about the editor. The marks are kept in the note itself (see `splitInk`), so they move, rename
 * and back up with the note. Free-hand drawing lives in sketch blocks instead (see `sketch.ts`).
 */
export type Stroke = {
  /** `text` (follows the theme), `accent`, or a #rrggbb color. */
  color: string;
  /** Line width in pixels. */
  w: number;
  /** A highlighter stroke: wide and see-through. */
  hl?: boolean;
  /** x, y, x, y … in pixels. */
  pts: number[];
};
/** `box` is a rounded box round the words. */
export type MarkKind = 'hl' | 'ul' | 'box';
export type Mark = { kind: MarkKind; color: string; from: number; to: number; /** the marked text, to find it again */ text: string };
export type InkDoc = { v: 1; marks: Mark[] };

export const emptyInk = (): InkDoc => ({ v: 1, marks: [] });
export const isEmptyInk = (d: InkDoc) => !d.marks.length;

// ---- Saving ----

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const KINDS: MarkKind[] = ['hl', 'ul', 'box'];
/** Marks saved as `circle` (an oval, which was dropped) are boxes now. */
const kindOf = (k: unknown) => (k === 'circle' ? 'box' : k);
const COLOR = /^(text|accent|#[0-9a-fA-F]{6})$/;

/** A stroke read from saved data; null when it makes no sense. */
export function cleanStroke(s: any): Stroke | null {
  if (!s || !Array.isArray(s.pts) || s.pts.length < 2 || !s.pts.every((n: unknown) => typeof n === 'number' && Number.isFinite(n))) return null;
  return { color: COLOR.test(s.color) ? s.color : 'text', w: Math.min(40, Math.max(1, num(s.w, 2))), ...(s.hl === true && { hl: true }), pts: s.pts.slice(0, s.pts.length - (s.pts.length % 2)) };
}

/** Reads saved ink; anything that does not make sense is left out, never thrown. (Older notes also held free drawings, which are no longer kept.) */
export function parseInk(json: string | undefined | null): InkDoc {
  if (!json) return emptyInk();
  let raw: any;
  try { raw = JSON.parse(json); } catch { return emptyInk(); }
  if (!raw || typeof raw !== 'object') return emptyInk();
  const marks: Mark[] = (Array.isArray(raw.marks) ? raw.marks : [])
    .filter((m: any) => m && KINDS.includes(kindOf(m.kind) as MarkKind) && typeof m.text === 'string' && m.text && num(m.to) > num(m.from))
    .map((m: any): Mark => ({ kind: kindOf(m.kind) as MarkKind, color: COLOR.test(m.color) ? m.color : 'text', from: Math.max(0, num(m.from)), to: num(m.to), text: m.text }));
  return { v: 1, marks };
}

/** The saved form: compact, and with nothing that could end an HTML comment. Empty when there is no ink. */
export function serializeInk(d: InkDoc): string {
  if (isEmptyInk(d)) return '';
  return JSON.stringify(d).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

const BLOCK = /(?:\n\n|\n)<!-- vega-ink\n([\s\S]*?)\n-->\s*$/;
/** A note's file text ends with its ink in a comment, which Markdown tools do not show. */
export const joinInk = (text: string, ink: string | undefined) => (ink ? `${text}\n\n<!-- vega-ink\n${ink}\n-->\n` : text);
export function splitInk(text: string): { text: string; ink: string } {
  const m = BLOCK.exec(text);
  return m ? { text: text.slice(0, m.index), ink: m[1] } : { text, ink: '' };
}

/** Where a marked range is now: where it was if the same text is there, else the nearest copy of it. */
export function resolveMark(body: string, m: Mark): { from: number; to: number } | null {
  if (body.slice(m.from, m.to) === m.text) return { from: m.from, to: m.to };
  let best: number | null = null;
  for (let i = body.indexOf(m.text); i >= 0; i = body.indexOf(m.text, i + 1)) if (best === null || Math.abs(i - m.from) < Math.abs(best - m.from)) best = i;
  return best === null ? null : { from: best, to: best + m.text.length };
}

// ---- Strokes ----

export const round1 = (n: number) => Math.round(n * 10) / 10;

/** Ramer–Douglas–Peucker: drops points that are within `eps` of the line between their neighbours. */
export function simplify(pts: number[], eps = 0.8): number[] {
  const n = pts.length / 2;
  if (n <= 2) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = -1, far = 0;
    for (let i = a + 1; i < b; i++) {
      const d = distToSegment(pts[2 * i], pts[2 * i + 1], pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1]);
      if (d > far) { far = d; worst = i; }
    }
    if (worst >= 0 && far > eps) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(round1(pts[2 * i]), round1(pts[2 * i + 1]));
  return out;
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** An SVG path through the points, rounded off through the midpoints; a dot for a single tap. */
export function strokePath(pts: number[]): string {
  const n = pts.length / 2;
  if (n === 0) return '';
  if (n === 1) return `M${pts[0]} ${pts[1]}h.01`;
  if (n === 2) return `M${pts[0]} ${pts[1]}L${pts[2]} ${pts[3]}`;
  let d = `M${pts[0]} ${pts[1]}`;
  for (let i = 1; i < n - 1; i++) d += `Q${pts[2 * i]} ${pts[2 * i + 1]} ${round1((pts[2 * i] + pts[2 * i + 2]) / 2)} ${round1((pts[2 * i + 1] + pts[2 * i + 3]) / 2)}`;
  return `${d}L${pts[2 * n - 2]} ${pts[2 * n - 1]}`;
}

export type Box = { x0: number; y0: number; x1: number; y1: number };
export function bounds(pts: number[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
  return { x0, y0, x1, y1 };
}

/** Whether a point is on the stroke, give or take `r` (the eraser's reach plus half the line). */
export function touches(s: Stroke, x: number, y: number, r: number): boolean {
  const reach = r + s.w / 2, p = s.pts;
  if (p.length === 2) return Math.hypot(x - p[0], y - p[1]) <= reach;
  for (let i = 0; i + 3 < p.length; i += 2) if (distToSegment(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= reach) return true;
  return false;
}

// ---- Gestures: a stroke that means a mark on the text ----

/** How far a stroke strays from the straight line between its ends, as a share of that line's length (0 = ruler-straight). */
export function wobble(pts: number[]): number {
  const n = pts.length / 2;
  if (n < 2) return 1;
  const ax = pts[0], ay = pts[1], bx = pts[2 * n - 2], by = pts[2 * n - 1];
  const len = Math.hypot(bx - ax, by - ay);
  if (!len) return 1;
  let far = 0;
  for (let i = 1; i < n - 1; i++) far = Math.max(far, distToSegment(pts[2 * i], pts[2 * i + 1], ax, ay, bx, by));
  return far / len;
}
/** Whether the stroke goes round and ends near where it started. */
export function isLoop(pts: number[], minHeight = 8): boolean {
  const n = pts.length / 2;
  if (n < 6) return false;
  const b = bounds(pts), size = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
  if (size < 24) return false;
  const closed = Math.hypot(pts[0] - pts[2 * n - 2], pts[1] - pts[2 * n - 1]) < size * 0.3;
  // it has to go round, not just be a line that comes back on itself
  return closed && b.y1 - b.y0 >= minHeight && b.x1 - b.x0 >= minHeight;
}

export type Gesture = { kind: 'underline' | 'sweep' | 'loop'; box: Box } | null;
/**
 * What a finished stroke could mean: a long, flat, straight line (underline, or a highlighter sweep) or a closed loop.
 * `lineHeight` sizes what counts as flat.
 */
export function gesture(pts: number[], lineHeight: number, highlighter: boolean): Gesture {
  if (pts.length < 4) return null;
  const box = bounds(pts), w = box.x1 - box.x0, h = box.y1 - box.y0;
  if (!highlighter && isLoop(pts, lineHeight * 0.4) && h < lineHeight * 2.6) return { kind: 'loop', box };
  if (w >= 20 && wobble(pts) < 0.12 && h < Math.max(lineHeight * 0.5, w * 0.12)) return { kind: highlighter ? 'sweep' : 'underline', box };
  if (highlighter && w >= 20) return { kind: 'sweep', box };
  return null;
}
