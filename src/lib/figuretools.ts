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
/** Everything the add box offers: a name, what it is, and the line it writes (the next free name, template fields empty). */
export type Addable = { label: string; hint: string; line: string };
export function addables(body: string): Addable[] {
  const fn = free(body, 'fghpqrstuvw');
  return [
    { label: 'Function', hint: 'y = f(x)', line: `${fn}(x) = x^2` },
    { label: 'Point', hint: 'x, y', line: `${nextPointName(body)} = (0, 0)` },
    { label: 'Slider', hint: 'min, max, start, step', line: `${free(body, 'abcdegkmnst')} = Slider(0, 5, 1, 0.1)` },
    ...COMMANDS.filter((c) => c.name !== 'Slider').map((c) => ({ label: c.name, hint: c.sig, line: template(c.name) ?? `${c.name}()` }))
  ];
}
/** The ones matching what was typed (names that begin with it first). */
export function findAddables(all: Addable[], q: string): Addable[] {
  const w = q.trim().toLowerCase();
  if (!w) return all;
  const at = (a: Addable) => a.label.toLowerCase().indexOf(w);
  return all.filter((a) => at(a) >= 0 || a.hint.toLowerCase().includes(w)).sort((a, b) => (at(a) === 0 ? 0 : 1) - (at(b) === 0 ? 0 : 1));
}
/** What a command's arguments are called (as a hint in its empty fields). */
export const hintsOf = (head: string): string[] => COMMANDS.find((c) => c.name.toLowerCase() === head.toLowerCase())?.sig.split(', ') ?? [];

// ---- how a row lays its fields out: `Circle: Position (x, y)  Radius (r)` ----

const PT = 'A or (x, y)';
type Group = [label: string, ...hints: string[]];
/** For each command, the ways its arguments can be grouped (the first is what completing a command starts with). A group has a label and a hint for each field in it. */
const LAYOUTS: Record<string, Group[][]> = {
  '': [[['Position', 'x', 'y']], [['Position', 'x', 'y', 'z']]],
  Circle: [[['Position', 'x', 'y'], ['Radius', 'r']], [['Center', PT], ['Radius', 'r or point']]],
  Sphere: [[['Center', PT], ['Radius', 'r']]],
  Segment: [[['From', PT], ['To', PT]], [['From', 'x', 'y'], ['To', 'x', 'y']]],
  Vector: [[['From', PT], ['To', PT]], [['From', 'x', 'y'], ['To', 'x', 'y']]],
  Line: [[['Through', PT], ['and', PT]], [['Through', 'x', 'y'], ['and', 'x', 'y']]],
  Ray: [[['Start', PT], ['Through', PT]], [['Start', 'x', 'y'], ['Through', 'x', 'y']]],
  Midpoint: [[['Of', PT], ['and', PT]], [['Of', 'x', 'y'], ['and', 'x', 'y']]],
  Perpendicular: [[['Through', PT], ['To line', 'line']]],
  Parallel: [[['Through', PT], ['To line', 'line']]],
  Intersect: [[['Of', 'a'], ['and', 'b']]],
  Angle: [[['From', PT], ['Vertex', PT], ['To', PT]]],
  Arc: [[['Center', PT], ['From', PT], ['To', PT]]],
  Bisector: [[['From', PT], ['Vertex', PT], ['To', PT]]],
  Ellipse: [[['Focus', PT], ['Focus', PT], ['Through', PT]]],
  Plane: [[['Through', PT], ['', PT], ['', PT]]],
  Glider: [[['On', 'object']]]
};
/** The groups of fields for a command (`head` is empty for a bare point) with this many arguments, or null when there is no such layout. */
export function layoutOf(head: string, n: number): Group[] | null {
  const key = Object.keys(LAYOUTS).find((k) => k.toLowerCase() === head.toLowerCase());
  if (key === undefined) return head.toLowerCase() === 'polygon' && n >= 3 ? [['Corners', ...Array<string>(n).fill(PT)]] : null;
  return LAYOUTS[key].find((l) => l.reduce((t, g) => t + g.length - 1, 0) === n) ?? null;
}
/** A command with its arguments left empty, for a command that shows its arguments as fields (`Circle(, , )`); null for the others. */
export function template(name: string): string | null {
  if (!FIELD_KINDS.has(name.toLowerCase())) return null;
  const first = LAYOUTS[Object.keys(LAYOUTS).find((k) => k.toLowerCase() === name.toLowerCase()) ?? '']?.[0];
  const n = first ? first.reduce((t, g) => t + g.length - 1, 0) : hintsOf(name).length;
  return n ? `${name}(${', '.repeat(n - 1)})` : null;
}
/** Whether a field takes a point (so the figure's point names are offered in it). */
export const isPointPart = (hint: string) => hint === PT || /^(center|point|object)/.test(hint);
const TIPS: Record<string, string> = {
  Slider: 'start is where it begins; step is optional',
  Circle: 'give a radius, or a point it passes through',
  Curve: 'x(t) and y(t) are formulas in t',
  Fill: 'f is the name of a function, a and b where to fill between',
  Riemann: 'f is the name of a function, n how many bars'
};
/** How to write a command: what goes in its fields, and a word on points. */
export function helpFor(head: string): string {
  const c = COMMANDS.find((x) => x.name.toLowerCase() === head.toLowerCase());
  if (!c) return '';
  const layouts = LAYOUTS[c.name] ?? [];
  const shape = layouts.length ? layouts.map((l) => l.map((g) => `${g[0] ? `${g[0]} ` : ''}(${g.slice(1).join(', ')})`).join(' · ')).join('\nor ') : `${c.name}(${c.sig})`;
  const tip = [layouts.some((l) => l.some((g) => g.includes(PT))) ? 'a point is a name (A) or coordinates like (1, 2)' : '', TIPS[c.name] ?? ''].filter(Boolean).join('; ');
  return `${c.name}: ${shape}${tip ? `\n${tip}` : ''}`;
}
