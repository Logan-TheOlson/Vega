/**
 * Figures in a note: a fenced `figure` block of GeoGebra-style commands, one per line.
 *
 *   ```figure
 *   view: -6..6, -4..4, h=320
 *   A = (1, 2)
 *   B = Point(4, 0)
 *   s = Segment(A, B)
 *   f(x) = sin(x)
 *   ```
 *
 * The text is the figure: the board is drawn from it, and moving a point on the board rewrites that point's line.
 * Pure: it knows nothing about the editor or the drawing library (see `figurebuild.ts` and `format/figure.ts`).
 */
export type View = { x0: number; x1: number; y0: number; y1: number; h: number; grid: boolean; axes: boolean; equal: boolean;
  /** No ranges were given, so a figure with data fits itself to the data. */ auto: boolean; title: string; xlabel: string; ylabel: string; legend: boolean; /** Held still: no moving or zooming, points stay put, the page scrolls over it. */ locked: boolean;
  /** A 3D figure (`view: 3d`): a third range, z, is read after x and y. */ d3: boolean; z0: number; z1: number };
/** One line: `Name = Command(args)`; `cmd` is the command (a bare `(x, y)` is a `Point`, `f(x) = …` a `Function`). */
export type Line = { n: number; name: string | null; cmd: string; args: string[]; text: string; /** Settings in braces after the command: `{color=red, dashed}`. */ style: Record<string, string> };
export type Problem = { n: number; message: string };
export type Figure = { view: View; lines: Line[]; problems: Problem[] };

export const MIN_H = 120, MAX_H = 1000;
export const DEFAULT_VIEW: View = { x0: -6, x1: 6, y0: -4, y1: 4, h: 300, grid: true, axes: true, equal: false, auto: true, title: '', xlabel: '', ylabel: '', legend: true, locked: false, d3: false, z0: -3, z1: 3 };
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

// ---- finding the blocks ----

export type FoundFigure = { from: number; to: number; bodyFrom: number; bodyTo: number; body: string };
const BLOCK = /^```figure[ \t]*\n([\s\S]*?)\n?^```[ \t]*$/gm;
/** Every figure block in a note's text: where it is, and where its body (the commands) is. */
export function findFigures(text: string): FoundFigure[] {
  if (!text.includes('```figure')) return [];
  return [...text.matchAll(BLOCK)].map((m) => {
    const from = m.index!, bodyFrom = text.indexOf('\n', from) + 1;
    return { from, to: from + m[0].length, bodyFrom, bodyTo: bodyFrom + m[1].length, body: m[1] };
  });
}

/** The text of a starter figure: a graph and a couple of points to move. */
export const newFigureText = () => '```figure\nview: -6..6, -4..4\nf(x) = sin(x)\nA = (1, 2)\nB = (4, 0)\ns = Segment(A, B)\n```';

// ---- reading ----

/** The settings a line may end with, in braces. */
export const STYLE_KEYS = ['color', 'dash', 'dashed', 'width', 'size', 'label', 'nolabel', 'fill', 'hidden', 'name'];
/** Takes `{color=red, dashed}` off the end of a line; null when the line does not end in settings. */
function takeStyle(text: string): { rest: string; values: Record<string, string> } | null {
  const m = /\s*\{([^{}]*)\}$/.exec(text);
  if (!m || m.index === 0) return null;
  const values: Record<string, string> = {};
  for (const item of splitArgs(m[1])) {
    const kv = /^([a-z]+)\s*(?:=\s*(.+))?$/i.exec(item);
    if (!kv || !STYLE_KEYS.includes(kv[1].toLowerCase())) return null;
    values[kv[1].toLowerCase()] = (kv[2]?.trim() ?? 'true').replace(/^"(.*)"$/s, '$1');
  }
  return { rest: text.slice(0, m.index).trimEnd(), values };
}

/** Splits at the commas that are not inside brackets or quotes. */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0, quote = false, cur = '';
  for (const ch of s) {
    if (ch === '"') quote = !quote;
    if (!quote) {
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
      else if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    }
    cur += ch;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}
const balanced = (s: string) => { let d = 0, q = false; for (const c of s) { if (c === '"') q = !q; if (q) continue; if (c === '(') d++; else if (c === ')' && --d < 0) return false; } return d === 0 && !q; };

const NAME = String.raw`[A-Za-z_][A-Za-z0-9_]*`;
const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
export const numberOf = (s: string): number | null => (NUM.test(s.trim()) ? Number(s) : null);

/** Reads the `view:` line's settings into `view`; `seen` counts the ranges so far (the first is x, the second y). */
function readView(rest: string, view: View, seen: { ranges: number }): string | null {
  for (const part of splitArgs(rest)) {
    const text = /^(title|xlabel|ylabel)\s*=\s*"(.*)"$/i.exec(part);
    if (text) { view[text[1].toLowerCase() as 'title' | 'xlabel' | 'ylabel'] = text[2]; continue; }
    const range = /^(-?[\d.]+)\s*\.\.\s*(-?[\d.]+)$/.exec(part);
    const set = /^(h|grid|axes|equal|legend|locked)\s*(?:=\s*(\S+))?$/i.exec(part);
    const flag = /^(no)?(grid|axes|equal|legend|locked)$/i.exec(part);
    if (/^3d$/i.test(part)) { view.d3 = true; continue; }
    if (range) {
      const [a, b] = [Number(range[1]), Number(range[2])];
      if (!(a < b)) return `a range must go up (${part})`;
      view.auto = false;
      const k = seen.ranges++;
      if (k === 0) { view.x0 = a; view.x1 = b; } else if (k === 1) { view.y0 = a; view.y1 = b; } else { view.z0 = a; view.z1 = b; }
    } else if (set && set[1].toLowerCase() === 'h') {
      const h = Number(set[2]);
      if (!Number.isFinite(h)) return `h needs a number (${part})`;
      view.h = clamp(Math.round(h), MIN_H, MAX_H);
    } else if (flag) view[flag[2].toLowerCase() as 'grid' | 'axes' | 'equal' | 'legend' | 'locked'] = !flag[1];
    else if (set) view[set[1].toLowerCase() as 'grid' | 'axes' | 'equal' | 'legend' | 'locked'] = set[2] !== 'false' && set[2] !== '0';
    else return `not understood: ${part}`;
  }
  return null;
}

/** Reads a figure's commands. A line that makes no sense is reported and left out; the rest still draw. */
export function parseFigure(body: string): Figure {
  const view: View = { ...DEFAULT_VIEW }, lines: Line[] = [], problems: Problem[] = [], seen = { ranges: 0 };
  body.split('\n').forEach((raw, i) => {
    const n = i + 1;
    let text = raw.trim();
    if (!text || text.startsWith('#')) return;
    const style = takeStyle(text);
    if (style) text = style.rest;
    const bad = (message: string) => problems.push({ n, message });
    let m: RegExpExecArray | null;
    if ((m = /^view\s*:(.*)$/i.exec(text))) { const e = readView(m[1], view, seen); if (e) bad(e); return; }
    if (!balanced(text)) return bad('brackets do not match');
    // f(x) = expr   (or  y = expr)
    if ((m = new RegExp(`^(${NAME})\\(\\s*x\\s*\\)\\s*=\\s*(.+)$`).exec(text)) || (m = /^(y)\s*=\s*(.+)$/.exec(text))) { lines.push({ n, name: m[1] === 'y' ? null : m[1], cmd: 'Function', args: [m[2].trim()], text, style: style?.values ?? {} }); return; }
    // f(x, y) = expr   (or  z = expr)  a surface in a 3D figure
    if ((m = new RegExp(`^(${NAME})\\(\\s*x\\s*,\\s*y\\s*\\)\\s*=\\s*(.+)$`).exec(text)) || (m = /^(z)\s*=\s*(.+)$/.exec(text))) { lines.push({ n, name: m[1] === 'z' ? null : m[1], cmd: 'Surface', args: [m[2].trim()], text, style: style?.values ?? {} }); return; }
    // Name = rest   (or no name)
    let name: string | null = null, rest = text;
    if ((m = new RegExp(`^(${NAME})\\s*=\\s*(.+)$`).exec(text))) { name = m[1]; rest = m[2].trim(); }
    if (rest.startsWith('[') && rest.endsWith(']')) { lines.push({ n, name, cmd: 'List', args: splitArgs(rest.slice(1, -1)), text, style: style?.values ?? {} }); return; }
    if (rest.startsWith('(') && rest.endsWith(')')) { const a = splitArgs(rest.slice(1, -1)); if ((a.length === 2 || a.length === 3) && a.every(Boolean)) { lines.push({ n, name, cmd: 'Point', args: a, text, style: style?.values ?? {} }); return; } return bad('a point needs (x, y), or (x, y, z) in a 3D figure'); }
    if ((m = new RegExp(`^(${NAME})\\((.*)\\)$`).exec(rest))) { lines.push({ n, name, cmd: m[1][0].toUpperCase() + m[1].slice(1), args: splitArgs(m[2]).filter((a, k, all) => a || k < all.length - 1), text, style: style?.values ?? {} }); return; }
    if (name && rest) { lines.push({ n, name, cmd: 'Number', args: [rest], text, style: style?.values ?? {} }); return; }
    bad('not understood');
  });
  return { view, lines, problems };
}

// ---- writing ----

const round = (v: number, d: number) => { const p = 10 ** d; return Math.round(v * p) / p; };
/** A number for the text: as few digits as the precision allows (`step` is the smallest move that matters). */
export const tidy = (v: number, step: number) => String(round(v, clamp(Math.ceil(-Math.log10(step)) + 1, 0, 6)));

/** The figure's text with the point called `name` moved to (x, y); null when there is no such point to move. */
export function movePoint(body: string, name: string, x: number, y: number, step = 0.1): string | null {
  const lines = body.split('\n');
  let at = -1, head: RegExpExecArray | null = null;
  lines.forEach((l, i) => { const h = /^(\s*(\w+)\s*=\s*(?:Point)?)\(([^()]*)\)(\s*\{[^{}]*\})?\s*$/i.exec(l); if (h && h[2] === name) { at = i; head = h; } });
  if (!head) return null;
  const parts = splitArgs((head as RegExpExecArray)[3]);
  if (parts.length !== 2 || parts.some((p) => numberOf(p) === null)) return null;
  lines[at] = `${(head as RegExpExecArray)[1]}(${tidy(x, step)}, ${tidy(y, step)})${(head as RegExpExecArray)[4] ?? ''}`;
  return lines.join('\n');
}

/** The view line of a figure with a new height (adding the line when there is none). */
export function withHeight(body: string, h: number): string {
  const lines = body.split('\n'), v = lines.findIndex((l) => /^\s*view\s*:/i.test(l)), hh = `h=${clamp(Math.round(h), MIN_H, MAX_H)}`;
  if (v < 0) return `view: ${hh}\n${body}`;
  lines[v] = /\bh\s*=/.test(lines[v]) ? lines[v].replace(/\bh\s*=\s*[^,\s]+/, hh) : `${lines[v].trimEnd()}, ${hh}`;
  return lines.join('\n');
}

/** A tidy spacing for ticks and grid lines (1, 2 or 5 times a power of ten) that gives about `count` of them over `range`. */
export function niceStep(range: number, count = 6): number {
  const raw = range / count;
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw)), f = raw / pow;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * pow;
}

/** The text with `locked` set or cleared on the view line. */
export function withLocked(body: string, on: boolean): string {
  const lines = body.split('\n'), v = lines.findIndex((l) => /^\s*view\s*:/i.test(l));
  if (v < 0) return on ? `view: locked\n${body}` : body;
  const rest = lines[v].replace(/^\s*view\s*:/i, '').split(',').map((x) => x.trim()).filter((x) => x && !/^(no)?locked$/i.test(x));
  lines[v] = `view: ${[...rest, ...(on ? ['locked'] : [])].join(', ')}`.trimEnd();
  if (!rest.length && !on) lines.splice(v, 1);
  return lines.join('\n');
}
