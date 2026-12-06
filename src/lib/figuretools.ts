import { parseFigure, tidy } from './figure';

/**
 * The drawing tools on a figure (the palette): each one adds lines to the figure's text from clicks on the board, so the
 * text stays the figure. Pure: the widget (`format/figure.ts`) does the clicking, this says what to write.
 */
export type ToolId = 'point' | 'segment' | 'line' | 'circle' | 'polygon' | 'midpoint';
/** What a tool needs: points to pick (polygon: as many as you like, closed by picking the first again) and the command it writes. */
export const TOOLS: { id: ToolId; title: string; picks: number; make: (names: string[]) => string; /** the result is a point, so it gets a name */ named?: boolean }[] = [
  { id: 'point', title: 'Point', picks: 0, make: () => '' },
  { id: 'segment', title: 'Segment', picks: 2, make: (n) => `Segment(${n.join(', ')})` },
  { id: 'line', title: 'Line', picks: 2, make: (n) => `Line(${n.join(', ')})` },
  { id: 'circle', title: 'Circle (centre, then a point on it)', picks: 2, make: (n) => `Circle(${n.join(', ')})` },
  { id: 'polygon', title: 'Polygon (click the first point again to close)', picks: Infinity, make: (n) => `Polygon(${n.join(', ')})` },
  { id: 'midpoint', title: 'Midpoint', picks: 2, make: (n) => `Midpoint(${n.join(', ')})`, named: true }
];

const used = (body: string) => new Set(parseFigure(body).lines.map((l) => l.name).filter(Boolean) as string[]);
/** The next free name from a list: A, B, C … then A1, B1 … */
function free(body: string, letters: string): string {
  const taken = used(body);
  for (let round = 0; ; round++) for (const c of letters) { const n = round ? `${c}${round}` : c; if (!taken.has(n)) return n; }
}
export const nextPointName = (body: string) => free(body, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
export const nextFunctionName = (body: string) => free(body, 'fgh');

/** The text with one more line at the end. */
export const appendLine = (body: string, line: string) => (body.trim() ? `${body.replace(/\s+$/, '')}\n${line}` : line);

/** The text with a new point at (x, y); `step` is how finely to round (the size of a pixel, ish). */
export function addPoint(body: string, x: number, y: number, step: number): { body: string; name: string } {
  const name = nextPointName(body);
  return { body: appendLine(body, `${name} = (${tidy(x, step)}, ${tidy(y, step)})`), name };
}

/** The text with the finished shape added, from the names of the points picked. */
export function addShape(body: string, id: ToolId, names: string[]): string {
  const tool = TOOLS.find((t) => t.id === id)!, line = tool.make(names);
  return appendLine(body, tool.named ? `${nextPointName(body)} = ${line}` : line);
}
/** The text with a function added, from what was typed after `f(x) =`. */
export const addFunction = (body: string, formula: string) => appendLine(body, `${nextFunctionName(body)}(x) = ${formula.trim()}`);

// ---- the list beside a figure: one editable row for each command ----

/** The rows of the list: the commands, as lines of the text (`n` counts from 1, as the problems do). The view line and blank lines are not rows. */
export const rowsOf = (body: string): { n: number; text: string }[] =>
  body.split('\n').flatMap((text, i) => (text.trim() && !/^\s*view\s*:/i.test(text) ? [{ n: i + 1, text }] : []));
/** The text with line `n` replaced (an empty replacement takes the line out). */
export function setRow(body: string, n: number, text: string): string {
  const lines = body.split('\n');
  if (text.trim()) lines.splice(n - 1, 1, text.replace(/\n/g, ' ')); else lines.splice(n - 1, 1);
  return lines.join('\n');
}
/** A line with `hidden` in its braces added or taken out. */
export function toggleHidden(text: string): string {
  const m = /\s*\{([^{}]*)\}\s*$/.exec(text);
  if (!m) return `${text.trimEnd()} {hidden}`;
  const items = m[1].split(',').map((s) => s.trim()).filter(Boolean), had = items.includes('hidden');
  const next = had ? items.filter((s) => s !== 'hidden') : [...items, 'hidden'];
  return text.slice(0, m.index) + (next.length ? ` {${next.join(', ')}}` : '');
}
