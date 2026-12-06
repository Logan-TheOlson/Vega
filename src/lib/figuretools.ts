import { parseFigure, splitArgs, tidy } from './figure';

/**
 * The drawing tools on a figure (the palette): a point is a click, the shapes are dragged out; each adds lines to the figure's
 * text, so the text stays the figure. Pure: the widget (`format/figure.ts`) does the clicking, this says what to write.
 */
export type ToolId = 'point' | 'segment' | 'line' | 'circle' | 'polygon' | 'midpoint';
export const TOOLS: { id: ToolId; title: string }[] = [
  { id: 'point', title: 'Point (click)' },
  { id: 'segment', title: 'Segment (drag)' },
  { id: 'line', title: 'Line (drag)' },
  { id: 'circle', title: 'Circle (drag from the center out)' },
  { id: 'polygon', title: 'Rectangle (drag corner to corner)' },
  { id: 'midpoint', title: 'Midpoint (drag between two points)' }
];

const used = (body: string) => new Set(parseFigure(body).lines.map((l) => l.name).filter(Boolean) as string[]);
/** The next free name from a list: A, B, C … then A1, B1 … */
function free(body: string, letters: string): string {
  const taken = used(body);
  for (let round = 0; ; round++) for (const c of letters) { const n = round ? `${c}${round}` : c; if (!taken.has(n)) return n; }
}
export const nextPointName = (body: string) => free(body, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ');

/** The text with one more line at the end. */
export const appendLine = (body: string, line: string) => (body.trim() ? `${body.replace(/\s+$/, '')}\n${line}` : line);

/** The text with a new point at (x, y); `step` is how finely to round (the size of a pixel, ish). */
export function addPoint(body: string, x: number, y: number, step: number): { body: string; name: string } {
  const name = nextPointName(body);
  return { body: appendLine(body, `${name} = (${tidy(x, step)}, ${tidy(y, step)})`), name };
}

type End = { x: number; y: number; hit?: string };
/** The text with a shape dragged from one end to the other: each end is an existing point (`hit`) or gets a new one; a rectangle has four new corners. */
export function addDragged(body: string, tool: ToolId, from: End, to: End, step: number): string {
  if (tool === 'point') return addPoint(body, to.x, to.y, step).body;
  if (tool === 'polygon') {
    const names: string[] = [];
    for (const [x, y] of [[from.x, from.y], [to.x, from.y], [to.x, to.y], [from.x, to.y]]) { const r = addPoint(body, x, y, step); body = r.body; names.push(r.name); }
    return appendLine(body, `Polygon(${names.join(', ')})`);
  }
  const names = [from, to].map((e) => { if (e.hit) return e.hit; const r = addPoint(body, e.x, e.y, step); body = r.body; return r.name; });
  const line = { segment: 'Segment', line: 'Line', circle: 'Circle', midpoint: 'Midpoint' }[tool];
  return appendLine(body, `${tool === 'midpoint' ? `${nextPointName(body)} = ` : ''}${line}(${names.join(', ')})`);
}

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

// ---- groups in the list: a line `# Name` begins a group, which holds the lines under it ----

/** Whether a row is a group's heading. */
export const isHeader = (text: string) => /^\s*#/.test(text);
const isView = (text: string) => /^\s*view\s*:/i.test(text);
/**
 * The text with line `from` (1-based) moved to just before line `before` (past the end for the very end). A group's heading
 * takes the lines under it along. Moving a row just below a heading puts it in that group.
 */
export function moveBlock(body: string, from: number, before: number): string {
  const lines = body.split('\n');
  let end = from;
  if (isHeader(lines[from - 1] ?? '')) while (end < lines.length && !isHeader(lines[end]) && !isView(lines[end])) end++;
  if (before > lines.length) while (before > 1 && !lines[before - 2].trim()) before--; // (the end: before any blank lines left there)
  if (before >= from && before <= end + 1) return body;
  const block = lines.splice(from - 1, end - from + 1);
  lines.splice(before - 1 - (before > from ? block.length : 0), 0, ...block);
  return lines.join('\n');
}

// ---- rows that show their arguments as fields ----

/** The kinds whose rows show their arguments as little editable fields (a point's x and y, a circle's center and radius…). */
const FIELD_KINDS = new Set('point segment line ray vector midpoint circle ellipse polygon perpendicular parallel intersect angle arc bisector glider sphere plane'.split(' '));
/** A line cut into what comes before its arguments, the arguments, and its style braces: `A = (1, 2) {color=red}` → `A = `, `1`, `2`, ` {color=red}`. */
export type Fields = { pre: string; args: string[]; post: string };
/** The fields of a row, or null when its line is not a plain `Name = Command(args)` / `(x, y)` of a kind that has them. */
export function fieldsOf(text: string, kind?: string): Fields | null {
  if (kind && !FIELD_KINDS.has(kind)) return null;
  const m = /^(\s*(?:[A-Za-z][\w']*\s*=\s*)?(?:[A-Za-z]\w*)?)\((.*)\)(\s*\{[^{}]*\})?\s*$/.exec(text);
  if (!m) return null;
  const word = /(?:^|=)\s*([A-Za-z]\w*)$/.exec(m[1])?.[1], head = !!word, args = splitArgs(m[2]);
  if (!args.length) return null;
  if (!kind && !(word && FIELD_KINDS.has(word.toLowerCase()))) return null; // (a line just typed, not made into anything yet, goes by its command)
  if (kind === 'point' && (head || args.length < 2 || args.length > 3)) return null;
  return { pre: m[1], args, post: m[3] ?? '' };
}
/** The line for a row's fields with new values in them. */
export const fromFields = (f: Fields, args: string[]): string => `${f.pre}(${args.join(', ')})${f.post}`;

// ---- completing commands as they are typed ----

/** The commands that can be typed, with what goes in them. */
export const COMMANDS: { name: string; sig: string }[] = [
  ['Slider', 'min, max, start, step'], ['Segment', 'A, B'], ['Line', 'A, B'], ['Ray', 'A, B'], ['Vector', 'A, B'], ['Circle', 'center, point or radius'], ['Ellipse', 'F1, F2, point'],
  ['Polygon', 'A, B, C'], ['Midpoint', 'A, B'], ['Perpendicular', 'point, line'], ['Parallel', 'point, line'], ['Intersect', 'a, b'], ['Angle', 'A, B, C'], ['Arc', 'center, A, B'], ['Bisector', 'A, B, C'],
  ['Glider', 'object'], ['Curve', 'x(t), y(t), t0, t1'], ['Text', 'x, y, "text"'], ['Scatter', 'list'], ['Plot', 'list'], ['Bars', 'list'], ['Histogram', 'list'], ['Fill', 'f, a, b'],
  ['Riemann', 'f, n, a, b'], ['Surface', 'f(x, y)'], ['ParamSurface', 'x(u, v), y(u, v), z(u, v)'], ['Curve3', 'x(t), y(t), z(t), t0, t1'], ['Sphere', 'center, radius'], ['Plane', 'A, B, C']
].map(([name, sig]) => ({ name, sig }));
/** The commands that begin like the word being typed at `cursor` (a command goes after `=` or at the start of a line), and where that word starts. */
export function suggest(text: string, cursor: number): { from: number; items: typeof COMMANDS } | null {
  if (/^\s*([A-Za-z]\w*\s*\(\s*x(?:\s*,\s*y)?\s*\)|[yz])\s*=/.test(text)) return null; // (an equation, not a command)
  const m = /(^\s*|=\s*)([A-Za-z]+)$/.exec(text.slice(0, cursor));
  if (!m || (!m[1].includes('=') && m[2].length < 3)) return null;
  const word = m[2].toLowerCase(), items = COMMANDS.filter((c) => c.name.toLowerCase().startsWith(word)).slice(0, 5);
  return items.length ? { from: cursor - m[2].length, items } : null;
}
/** What a command's arguments are called (as a hint in its empty fields). */
export const hintsOf = (head: string): string[] => COMMANDS.find((c) => c.name.toLowerCase() === head.toLowerCase())?.sig.split(', ') ?? [];
/** A command with its arguments left empty, for a command that shows its arguments as fields (`Circle(, )`); null for the others. */
export function template(name: string): string | null {
  const n = hintsOf(name).length;
  return n && FIELD_KINDS.has(name.toLowerCase()) ? `${name}(${', '.repeat(n - 1)})` : null;
}
/** Whether an argument is a point (so a name from the figure, or coordinates, fit in it). */
export const isPointPart = (hint: string) => /^(center|point|object|[A-Z]\d?$)/.test(hint);
const TIPS: Record<string, string> = {
  Slider: 'start is where it begins; step is optional',
  Circle: 'give a point on it, or a radius (a number)',
  Curve: 'x(t) and y(t) are formulas in t',
  Fill: 'f is the name of a function, a and b where to fill between',
  Riemann: 'f is the name of a function, n how many bars'
};
/** How to write a command, as one line: its arguments, and what goes in them. */
export function helpFor(head: string): string {
  const c = COMMANDS.find((x) => x.name.toLowerCase() === head.toLowerCase());
  if (!c) return '';
  const tip = [c.sig.split(', ').some(isPointPart) ? 'a point is a name (A) or coordinates like (1, 2)' : '', TIPS[c.name] ?? ''].filter(Boolean).join('; ');
  return `${c.name}(${c.sig})${tip ? ` — ${tip}` : ''}`;
}
