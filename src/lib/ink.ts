/**
 * Ink on a note: pen strokes that belong to a place in the text, and marks (highlight, underline, circle) on a range of it.
 * Pure: it knows nothing about the editor. Everything is kept in the note itself (see `splitInk`), so it moves, renames
 * and backs up with the note.
 *
 * Strokes are stored in groups. A group is anchored to the start of a line of the note, and its strokes are measured from
 * that line's top, so the ink follows its paragraph when the text above it changes or the window is resized.
 */
import { IMAGE_SRC, base64ToBytes, bytesToBase64, mimeOf } from './images';

export type Stroke = {
  /** `text` (follows the theme), `accent`, or a #rrggbb color. */
  color: string;
  /** Line width in pixels. */
  w: number;
  /** A highlighter stroke: wide and see-through. */
  hl?: boolean;
  /** x, y, x, y … in pixels, from the group's origin. */
  pts: number[];
};
/** The start of a line: its offset in the note, and the beginning of its text to find it again if the note was edited elsewhere. */
export type Anchor = { pos: number; text: string };
export type Group = {
  id: string;
  /** Null once the line it belonged to is gone: the ink is kept, dimmed, until it is attached to a line again or erased. */
  anchor: Anchor | null;
  /** The word the ink hangs from: its offset from the start of that line. The strokes are measured from that word, so the ink follows it when the text reflows. Missing in older ink, which hangs from the top of the line. */
  at?: number;
  /** x is measured from the text column's left edge (`l`) or from its right edge (`r`: only drawings from the old margin, new ones are always `l`). */
  edge: 'l' | 'r';
  /** Where the group's origin was last seen, from the top of the note; used to show it while it has no anchor. */
  y: number;
  /** Text wraps around the drawing: for `rows` lines from the anchor line, `w` pixels are kept free on the `side` the drawing is on. */
  wrap?: Wrap;
  /** A floating picture (a stored one, `images/<name>`) with its top left corner at `x`, `y` from the group's origin. Such a group may have no strokes. */
  img?: FloatImg;
  strokes: Stroke[];
};
export type FloatImg = { src: string; x: number; y: number; w: number; h: number };
export type Wrap = { side: 'l' | 'r'; w: number; rows: number };
export type MarkKind = 'hl' | 'ul' | 'circle';
export type Mark = { kind: MarkKind; color: string; from: number; to: number; /** the marked text, to find it again */ text: string };
export type InkDoc = { v: 1; groups: Group[]; marks: Mark[] };

export const emptyInk = (): InkDoc => ({ v: 1, groups: [], marks: [] });
export const isEmptyInk = (d: InkDoc) => !d.groups.length && !d.marks.length;

// ---- Saving ----

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const KINDS: MarkKind[] = ['hl', 'ul', 'circle'];
const COLOR = /^(text|accent|#[0-9a-fA-F]{6})$/;

function wrapOf(w: any): Wrap | undefined {
  if (!w || (w.side !== 'l' && w.side !== 'r')) return undefined;
  return { side: w.side, w: Math.min(4000, Math.max(0, Math.round(num(w.w)))), rows: Math.min(200, Math.max(1, Math.floor(num(w.rows, 1)))) };
}

function imgOf(i: any): FloatImg | undefined {
  if (!i || typeof i.src !== 'string' || !IMAGE_SRC.test(i.src)) return undefined;
  const w = num(i.w), h = num(i.h);
  return w >= 8 && h >= 8 ? { src: i.src, x: num(i.x), y: num(i.y), w: Math.min(4000, w), h: Math.min(4000, h) } : undefined;
}

/** Moves everything in a group (strokes and picture) by the same amount, for when the point it is measured from changes. */
export const shiftGroup = (g: Group, dx: number, dy: number): Group => ({
  ...g,
  strokes: g.strokes.map((s) => ({ ...s, pts: s.pts.map((v, i) => round1(v + (i % 2 ? dy : dx))) })),
  ...(g.img && { img: { ...g.img, x: round1(g.img.x + dx), y: round1(g.img.y + dy) } })
});

/** The names of the stored pictures floating in some ink, so they are not taken for unused. */
export const inkImageNames = (ink: string | undefined): string[] =>
  ink ? [...ink.matchAll(/images\/([0-9a-f]{16}\.(?:png|jpg|gif|webp))/g)].map((m) => m[1]) : [];

const INK_REF = /("src":")images\/([0-9a-f]{16}\.(?:png|jpg|gif|webp))(")/g;
const INK_DATA = /("src":")(data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+)(")/g;
/** For backups: puts the floating pictures into the ink itself, so a backup is one self-contained file. */
export async function inlineInk(ink: string, read: (name: string) => Promise<Uint8Array | null>): Promise<string> {
  const names = inkImageNames(ink);
  if (!names.length) return ink;
  const uris = new Map<string, string>();
  for (const n of new Set(names)) {
    const bytes = await read(n).catch(() => null);
    if (bytes) uris.set(n, `data:${mimeOf(n)};base64,${bytesToBase64(bytes)}`);
  }
  return ink.replace(INK_REF, (whole, a, name, z) => (uris.has(name) ? `${a}${uris.get(name)}${z}` : whole));
}
/** The opposite: moves floating pictures kept inside the ink out into files (`save` returns the stored name). One that cannot be stored stays. */
export async function externalizeInk(ink: string, save: (mime: string, bytes: Uint8Array) => Promise<string | null>): Promise<string> {
  if (!ink.includes('data:image/')) return ink;
  const names = new Map<string, string | null>();
  for (const m of ink.matchAll(INK_DATA)) {
    if (names.has(m[2])) continue;
    try { names.set(m[2], await save(`image/${m[3]}`, base64ToBytes(m[2].slice(m[2].indexOf(',') + 1)))); } catch { names.set(m[2], null); }
  }
  return ink.replace(INK_DATA, (whole, a, uri, _t, z) => { const n = names.get(uri); return n ? `${a}images/${n}${z}` : whole; });
}

/** The box around a group's strokes and picture, from the group's origin (stroke widths included). */
export function groupBox(g: Pick<Group, 'strokes' | 'img'>): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (g.img) { x0 = g.img.x; y0 = g.img.y; x1 = g.img.x + g.img.w; y1 = g.img.y + g.img.h; }
  for (const s of g.strokes) {
    const r = s.w / 2;
    for (let i = 0; i + 1 < s.pts.length; i += 2) {
      x0 = Math.min(x0, s.pts[i] - r); x1 = Math.max(x1, s.pts[i] + r);
      y0 = Math.min(y0, s.pts[i + 1] - r); y1 = Math.max(y1, s.pts[i + 1] + r);
    }
  }
  return x0 > x1 ? { x0: 0, y0: 0, x1: 0, y1: 0 } : { x0, y0, x1, y1 };
}

/** Reads saved ink; anything that does not make sense is left out, never thrown. */
export function parseInk(json: string | undefined | null): InkDoc {
  if (!json) return emptyInk();
  let raw: any;
  try { raw = JSON.parse(json); } catch { return emptyInk(); }
  if (!raw || typeof raw !== 'object') return emptyInk();
  const groups: Group[] = (Array.isArray(raw.groups) ? raw.groups : [])
    .filter((g: any) => g && typeof g.id === 'string' && Array.isArray(g.strokes))
    .map((g: any): Group => ({
      id: g.id,
      anchor: g.anchor && typeof g.anchor.text === 'string' ? { pos: Math.max(0, num(g.anchor.pos)), text: g.anchor.text } : null,
      ...(typeof g.at === 'number' && g.at >= 0 && { at: Math.floor(g.at) }),
      edge: g.edge === 'r' ? 'r' : 'l',
      y: num(g.y),
      ...(wrapOf(g.wrap) && { wrap: wrapOf(g.wrap) }),
      ...(imgOf(g.img) && { img: imgOf(g.img) }),
      strokes: g.strokes
        .filter((s: any) => s && Array.isArray(s.pts) && s.pts.length >= 2 && s.pts.every((n: unknown) => typeof n === 'number' && Number.isFinite(n)))
        .map((s: any): Stroke => ({ color: COLOR.test(s.color) ? s.color : 'text', w: Math.min(40, Math.max(1, num(s.w, 2))), ...(s.hl === true && { hl: true }), pts: s.pts.slice(0, s.pts.length - (s.pts.length % 2)) }))
    }))
    .filter((g: Group) => g.strokes.length || g.img);
  const marks: Mark[] = (Array.isArray(raw.marks) ? raw.marks : [])
    .filter((m: any) => m && KINDS.includes(m.kind) && typeof m.text === 'string' && m.text && num(m.to) > num(m.from))
    .map((m: any): Mark => ({ kind: m.kind, color: COLOR.test(m.color) ? m.color : 'text', from: Math.max(0, num(m.from)), to: num(m.to), text: m.text }));
  return { v: 1, groups, marks };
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

// ---- Finding places again ----

const SNIP = 40;
/** The start of the line holding `pos`, and the beginning of its text. */
export function anchorAt(body: string, pos: number): Anchor {
  const start = body.lastIndexOf('\n', Math.max(0, pos) - 1) + 1;
  const end = body.indexOf('\n', start);
  return { pos: start, text: body.slice(start, Math.min(end < 0 ? body.length : end, start + SNIP)) };
}
const atLineStart = (body: string, p: number) => p === 0 || body[p - 1] === '\n';
/**
 * Where an anchor is in the note now. Usually exactly where it was left; if the note was edited elsewhere, the line whose
 * start matches, nearest to where it was. Null when that line is gone.
 */
export function resolveAnchor(body: string, a: Anchor): number | null {
  if (a.pos <= body.length && atLineStart(body, a.pos) && body.startsWith(a.text, a.pos)) return a.pos;
  if (!a.text.trim()) return a.pos <= body.length && atLineStart(body, a.pos) ? a.pos : null; // a blank line can only stay where it is
  let best: number | null = null;
  for (let i = body.indexOf(a.text); i >= 0; i = body.indexOf(a.text, i + 1)) {
    if (atLineStart(body, i) && (best === null || Math.abs(i - a.pos) < Math.abs(best - a.pos))) best = i;
  }
  return best;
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
