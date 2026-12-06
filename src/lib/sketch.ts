import { cleanStroke, round1, type Stroke } from './ink';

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
export type Sketch = { h: number; strokes: Stroke[]; locked?: boolean };
export const emptySketch = (): Sketch => ({ h: 240, strokes: [] });
export const clampH = (h: number) => Math.min(MAX_H, Math.max(MIN_H, Math.round(h) || emptySketch().h));

/** Reads a block's body; anything that does not make sense is left out, never thrown. */
export function parseSketch(body: string): Sketch {
  let raw: any;
  try { raw = JSON.parse(body); } catch { return emptySketch(); }
  if (!raw || typeof raw !== 'object') return emptySketch();
  const strokes = (Array.isArray(raw.s) ? raw.s : []).map((s: any) => cleanStroke(s && { color: s.c, w: s.w, hl: s.hl, pts: s.p })).filter((s: Stroke | null): s is Stroke => !!s);
  return { h: clampH(typeof raw.h === 'number' ? raw.h : emptySketch().h), strokes, ...(raw.lock === true && { locked: true }) };
}

/** The body of a block: one line. */
export const serializeSketch = (s: Sketch): string =>
  JSON.stringify({ h: s.h, ...(s.locked && { lock: true }), s: s.strokes.map((k) => ({ c: k.color, w: k.w, ...(k.hl && { hl: true }), p: k.pts.map(round1) })) });

export type FoundSketch = { from: number; to: number; bodyFrom: number; bodyTo: number; sketch: Sketch };
const BLOCK = /^```sketch[ \t]*\n([^\n]*)\n```[ \t]*$/gm;
/** Every sketch block in a note's text: where it is, where its body is, and what it holds. */
export function findSketches(text: string): FoundSketch[] {
  if (!text.includes('```sketch')) return [];
  return [...text.matchAll(BLOCK)].map((m) => {
    const from = m.index!, bodyFrom = text.indexOf('\n', from) + 1;
    return { from, to: from + m[0].length, bodyFrom, bodyTo: bodyFrom + m[1].length, sketch: parseSketch(m[1]) };
  });
}

/** The text of a new, empty sketch. */
export const newSketchText = () => '```sketch\n' + serializeSketch(emptySketch()) + '\n```';
