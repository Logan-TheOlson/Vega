import type { Stroke } from '../../../src/lib/modules/host';
import { host } from './host';

/**
 * A sketch inside a note: a fenced block of Markdown holding its strokes, so it sits in the text like any paragraph, moves
 * with it, and shows as a plain code block in other Markdown tools.
 *
 *     ```sketch
 *     {"h":240,"s":[{"c":"accent","w":2.2,"p":[10,10,50,40]}]}
 *     ```
 *
 * Strokes are measured in pixels from the canvas's top left corner, and the canvas is as wide as the note's column and `h`
 * high: a wider window shows more of it, and the drawing itself never changes size. `lock` keeps it from being drawn on.
 */
export const MIN_H = 80, MAX_H = 1400;
export type Backdrop = { kind: 'grid' | 'dots'; size: number };
export type Sketch = { h: number; strokes: Stroke[]; locked?: boolean; bg?: Backdrop };
/** The backgrounds on offer: a grid of lines or a lattice of dots, at three spacings (pixels). */
export const SPACINGS = [16, 28, 48];
const bgOf = (v: unknown): Backdrop | undefined => {
  const m = typeof v === 'string' ? /^(grid|dots):(\d{1,3})$/.exec(v) : null;
  return m && +m[2] >= 8 && +m[2] <= 120 ? { kind: m[1] as Backdrop['kind'], size: +m[2] } : undefined;
};
export const emptySketch = (): Sketch => ({ h: 240, strokes: [] });
export const clampH = (h: number) => Math.min(MAX_H, Math.max(MIN_H, Math.round(h) || emptySketch().h));

/** Reads a block's body; anything that does not make sense is left out, never thrown. */
export function parseSketch(body: string): Sketch {
  let raw: any;
  try { raw = JSON.parse(body); } catch { return emptySketch(); }
  if (!raw || typeof raw !== 'object') return emptySketch();
  const strokes = (Array.isArray(raw.s) ? raw.s : []).map((s: any) => host.strokes.cleanStroke(s && { color: s.c, w: s.w, hl: s.hl, pts: s.p })).filter((s: Stroke | null): s is Stroke => !!s);
  return { h: clampH(typeof raw.h === 'number' ? raw.h : emptySketch().h), strokes, ...(raw.lock === true && { locked: true }), ...(bgOf(raw.bg) && { bg: bgOf(raw.bg) }) };
}

/** The body of a block: one line. */
export const serializeSketch = (s: Sketch): string =>
  JSON.stringify({ h: s.h, ...(s.locked && { lock: true }), ...(s.bg && { bg: `${s.bg.kind}:${s.bg.size}` }), s: s.strokes.map((k) => ({ c: k.color, w: k.w, ...(k.hl && { hl: true }), p: k.pts.map(host.strokes.round1) })) });

export type FoundSketch = { from: number; to: number; bodyFrom: number; bodyTo: number; sketch: Sketch };
const BLOCK = /^```sketch[ \t]*\n([^\n]*)\n```[ \t]*$/gm;
/** Every sketch block in a note's text: where it is, where its body is, and what it holds. */
export function findSketches(text: string): FoundSketch[] {
  if (!text.includes('```sketch')) return [];
  return [...text.matchAll(BLOCK)].map((m) => {
    const from = m.index!, bodyFrom = text.indexOf('\n', from) + 1;
    return { from, to: from + m[0].length, bodyFrom, bodyTo: bodyFrom + m[1].length, sketch: parseCached(m[1]) };
  });
}
/** Blocks that did not change are not read again (typing elsewhere in the note finds every sketch each keystroke). The sketch is shared, so it must not be changed. */
const parsed = new Map<string, Sketch>();
function parseCached(body: string): Sketch {
  let s = parsed.get(body);
  if (!s) {
    s = parseSketch(body);
    if (parsed.size >= 64) parsed.delete(parsed.keys().next().value!);
    parsed.set(body, s);
  }
  return s;
}

/** The text of a new, empty sketch. */
export const newSketchText = () => '```sketch\n' + serializeSketch(emptySketch()) + '\n```';
