import { normalize } from './expr';
import { numberOf, splitArgs, type Figure, type Problem, type View } from './figure';

/**
 * What to draw for a figure, worked out without the drawing library: each object with what it is made of. Whoever draws it
 * (see `format/figure.ts`) turns a `ref` into the object of that name, a `num` into a number, and an `expr` into a formula.
 */
export type Arg = { ref: string } | { num: number } | { expr: string } | { str: string } | { /** x, y, x, y … */ pts: number[] };
export type Kind = 'point' | 'functiongraph' | 'curve' | 'segment' | 'line' | 'ray' | 'vector' | 'circle' | 'polygon' | 'midpoint' | 'slider' | 'text'
  | 'perpendicular' | 'parallel' | 'bisector' | 'intersect' | 'angle' | 'arc' | 'ellipse' | 'glider'
  | 'scatter' | 'plot' | 'bars' | 'fill' | 'riemann' | 'sphere' | 'plane' | 'surface' | 'curve3' | 'psurface';
/** How an object looks, from the settings after its command. */
export type Look = { /** the name in the legend */ name?: string; color?: string; dash?: boolean; width?: number; size?: number; fill?: string; label?: boolean; hidden?: boolean };
export type Op = { name: string; kind: Kind; args: Arg[]; /** the line it came from */ n: number; look: Look;
  /** A point with plain numbers for coordinates, which can be dragged (and written back), in 3D too. */ free?: boolean; /** Not drawn (a plain number, kept for formulas). */ hidden?: boolean; named: boolean };
/** `view` is the figure's view, fitted to its data when no ranges were given. */
/** `origin` is where the axes cross: null for the usual (0, 0); a figure fitted to data puts them at its left and bottom, as a plot would. */
export type Plan = { ops: Op[]; problems: Problem[]; view: View; origin: [number, number] | null };

/** What an argument must be: a point, a straight thing, anything with a path (lines, circles, curves), a number or formula. */
type Slot = 'point' | 'line' | 'path' | 'val' | 'expr' | 'str' | 'data' | 'fn';
const LINES: Kind[] = ['segment', 'line', 'ray', 'vector', 'perpendicular', 'parallel', 'bisector'];
const POINTS: Kind[] = ['point', 'midpoint', 'intersect', 'glider'];
const PATHS: Kind[] = [...LINES, 'circle', 'arc', 'ellipse', 'functiongraph', 'curve'];
const KIND_OF: Record<string, Kind[]> = { point: POINTS, line: LINES, path: PATHS, fn: ['functiongraph'] };

/** Each command: what it makes, and what its arguments are (`more`: how many optional ones may follow; `rest`: any number of these). */
const SPEC: Record<string, { kind: Kind; sig: Slot[]; more?: number; rest?: Slot; min?: number }> = {
  Point: { kind: 'point', sig: ['val', 'val'] },
  Function: { kind: 'functiongraph', sig: ['expr'], more: 2 },
  Curve: { kind: 'curve', sig: ['expr', 'expr', 'val', 'val'] },
  Segment: { kind: 'segment', sig: ['point', 'point'] },
  Line: { kind: 'line', sig: ['point', 'point'] },
  Ray: { kind: 'ray', sig: ['point', 'point'] },
  Vector: { kind: 'vector', sig: ['point', 'point'] },
  Midpoint: { kind: 'midpoint', sig: ['point', 'point'] },
  Circle: { kind: 'circle', sig: ['point', 'val'] },
  Polygon: { kind: 'polygon', sig: [], rest: 'point', min: 3 },
  Slider: { kind: 'slider', sig: ['val', 'val', 'val'], more: 1 },
  Text: { kind: 'text', sig: ['val', 'val', 'str'] },
  Perpendicular: { kind: 'perpendicular', sig: ['point', 'line'] },
  Parallel: { kind: 'parallel', sig: ['point', 'line'] },
  Bisector: { kind: 'bisector', sig: ['point', 'point', 'point'] },
  Intersect: { kind: 'intersect', sig: ['path', 'path'], more: 1 },
  Angle: { kind: 'angle', sig: ['point', 'point', 'point'] },
  Arc: { kind: 'arc', sig: ['point', 'point', 'point'] },
  Ellipse: { kind: 'ellipse', sig: ['point', 'point', 'point'] },
  Glider: { kind: 'glider', sig: ['path'], more: 2 },
  Scatter: { kind: 'scatter', sig: ['data'] },
  Plot: { kind: 'plot', sig: ['data'] },
  Bars: { kind: 'bars', sig: ['data'], more: 1 },
  Histogram: { kind: 'bars', sig: ['data'], more: 1 },
  Fill: { kind: 'fill', sig: ['fn', 'val', 'val'] },
  Riemann: { kind: 'riemann', sig: ['fn', 'val', 'val', 'val'] }
};
/** In a 3D figure these commands take different arguments, and there are more of them. */
const SPEC3: Record<string, { kind: Kind; sig: Slot[]; more?: number; rest?: Slot; min?: number }> = {
  Point: { kind: 'point', sig: ['val', 'val', 'val'] },
  Text: { kind: 'text', sig: ['val', 'val', 'val', 'str'] },
  Sphere: { kind: 'sphere', sig: ['point', 'val'] },
  Plane: { kind: 'plane', sig: ['point', 'point', 'point'] },
  Surface: { kind: 'surface', sig: ['expr'] },
  Curve3: { kind: 'curve3', sig: ['expr', 'expr', 'expr', 'val', 'val'] },
  ParamSurface: { kind: 'psurface', sig: ['expr', 'expr', 'expr', 'val', 'val', 'val', 'val'] }
};
/** What a 3D figure can hold of the usual commands (the rest are flat). */
const IN_3D = new Set<Kind>(['point', 'segment', 'line', 'vector', 'polygon', 'slider', 'text']);
export const COMMANDS = [...Object.keys(SPEC), ...Object.keys(SPEC3).filter((c) => !(c in SPEC))];

export const COLORS: Record<string, string> = { red: '#e5484d', blue: '#3e63dd', green: '#30a46c', orange: '#f76b15', purple: '#a78bfa', yellow: '#e5c07b', pink: '#f783ac', gray: '#8b90c0', text: 'text', accent: 'accent', black: 'text' };
const HEX = /^#[0-9a-fA-F]{6}$/;

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const val = (s: string): Arg => { const n = numberOf(s); return n === null ? { expr: normalize(s) } : { num: n }; };
const flag = (v: string | undefined) => v !== undefined && v !== 'false' && v !== '0';

/** The settings after a command, checked: what is wrong with them is said, and the rest still applies. */
function lookOf(style: Record<string, string>, bad: (m: string) => void): Look {
  const look: Look = {};
  for (const [k, v] of Object.entries(style)) {
    if (k === 'color' || k === 'fill') {
      const c = COLORS[v.toLowerCase()] ?? (HEX.test(v) ? v : undefined);
      if (c) look[k] = c; else bad(`${k} is a name (red, blue, green, orange, purple, yellow, pink, gray) or #rrggbb, not ${v}`);
    } else if (k === 'width' || k === 'size') {
      const n = numberOf(v);
      if (n !== null && n > 0 && n <= 20) look[k] = n; else bad(`${k} is a number from 1 to 20`);
    } else if (k === 'dash' || k === 'dashed') look.dash = flag(v);
    else if (k === 'label') look.label = flag(v) || v === 'show';
    else if (k === 'nolabel') look.label = false;
    else if (k === 'hidden') look.hidden = flag(v);
    else if (k === 'name') look.name = v;
  }
  return look;
}

type Data = { pts: number[]; pairs: boolean };
const PAIR = /^\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/;
/** Data as typed in a list: numbers (plotted against 1, 2, 3 …) or (x, y) pairs; a message when it is neither. */
export function parseData(items: string[]): Data | string {
  if (!items.length) return 'the list is empty';
  const pairs = items.map((i) => PAIR.exec(i));
  if (pairs.every(Boolean)) {
    const pts: number[] = [];
    for (const m of pairs) { const x = numberOf(m![1]), y = numberOf(m![2]); if (x === null || y === null) return `${m![0]} is not a pair of numbers`; pts.push(x, y); }
    return { pts, pairs: true };
  }
  const pts: number[] = [];
  for (const [i, it] of items.entries()) { const v = numberOf(it); if (v === null) return `${it} is not a number or an (x, y) pair`; pts.push(i + 1, v); }
  return { pts, pairs: false };
}
/** Counts of values in equal bins, as bars: the bin centers and counts, and the bin width. */
export function histogram(values: number[], bins?: number): { pts: number[]; width: number } {
  const n = values.length, lo = Math.min(...values), hi = Math.max(...values);
  const k = Math.max(1, Math.min(200, Math.round(bins ?? Math.ceil(Math.log2(n)) + 1))), width = (hi - lo) / k || 1;
  const counts = new Array<number>(k).fill(0);
  for (const v of values) counts[Math.min(k - 1, Math.floor((v - lo) / width))]++;
  return { pts: counts.flatMap((c, i) => [lo + width * (i + 0.5), c]), width };
}

/** The view, fitted to the data when the figure gave no ranges. */
function fit(view: View, ops: Op[]): { view: View; origin: [number, number] | null } {
  if (!view.auto) return { view, origin: null };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const add = (x: number, y: number, dx = 0) => { x0 = Math.min(x0, x - dx); x1 = Math.max(x1, x + dx); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const o of ops) {
    const d = o.args[0] && 'pts' in o.args[0] ? o.args[0].pts : null;
    if (d) { const half = o.kind === 'bars' ? ((o.args[1] as { num: number } | undefined)?.num ?? 0.8) / 2 : 0; for (let i = 0; i < d.length; i += 2) { add(d[i], d[i + 1], half); if (o.kind === 'bars') add(d[i], 0); } }
    else if (o.free) add((o.args[0] as { num: number }).num, (o.args[1] as { num: number }).num);
  }
  if (!Number.isFinite(x0) || !ops.some((o) => o.args[0] && 'pts' in o.args[0])) return { view, origin: null };
  const px = (x1 - x0) * 0.08 || 1, py = (y1 - y0) * 0.1 || 1;
  // (bars stand on the zero line)
  const origin: [number, number] = [x0 - px * 0.5, ops.some((o) => o.kind === 'bars') ? 0 : y0 - py * 0.5];
  return { view: { ...view, x0: x0 - px, x1: x1 + px, y0: y0 - py, y1: y1 + py }, origin };
}

/** Works out what a figure draws; lines that cannot be drawn are reported and skipped. */
export function planFigure(fig: Figure): Plan {
  const ops: Op[] = [], problems: Problem[] = [...fig.problems], made = new Map<string, Kind | 'list'>();
  const lists = new Map<string, Data>(), formulas = new Map<string, string>();
  let auto = 0;
  for (const l of fig.lines) {
    const bad = (message: string) => problems.push({ n: l.n, message });
    const look = lookOf(l.style, bad);
    // a plain number (`a = 2`) is a constant for formulas
    if (l.cmd === 'Number') {
      const v = numberOf(l.args[0]);
      if (v === null || !l.name) { bad(`not understood: ${l.text}`); continue; }
      ops.push({ name: l.name, kind: 'slider', args: [{ num: v - 1 }, { num: v + 1 }, { num: v }], n: l.n, hidden: true, named: true, look });
      made.set(l.name, 'slider');
      continue;
    }
    if (l.cmd === 'List') {
      const d = parseData(l.args);
      if (typeof d === 'string') bad(d); else if (!l.name) bad('a list needs a name'); else { lists.set(l.name, d); made.set(l.name, 'list'); }
      continue;
    }
    const d3 = fig.view.d3, spec = (d3 ? SPEC3[l.cmd] : undefined) ?? SPEC[l.cmd] ?? SPEC3[l.cmd];
    if (!spec) { bad(`unknown command ${l.cmd}`); continue; }
    if (!d3 && SPEC3[l.cmd] && !SPEC[l.cmd]) { bad(`${l.cmd} needs a 3D figure: add 3d to the view line`); continue; }
    if (d3 && !IN_3D.has(spec.kind) && !SPEC3[l.cmd]) { bad(`${l.cmd} is for flat figures, not 3D ones`); continue; }
    let args = l.args;
    if (spec.kind === 'curve' && args.length === 5 && IDENT.test(args[2])) args = [args[0], args[1], args[3], args[4]]; // Curve(x(t), y(t), t, a, b)
    if (spec.kind === 'circle' && args.length === 3) args = [`(${args[0]}, ${args[1]})`, args[2]]; // Circle(x, y, r)
    // coordinates in place of points: Segment(0, 0, 1, 1), Polygon(0, 0, 4, 0, 0, 3)
    if (spec.sig.length ? spec.sig.every((t) => t === 'point') && args.length === spec.sig.length * 2 : spec.rest === 'point' && args.length >= 6 && args.length % 2 === 0) {
      if (args.every((x) => 'num' in val(x))) args = args.flatMap((_, i) => (i % 2 ? [] : [`(${args[i]}, ${args[i + 1]})`]));
    }
    const max = spec.sig.length + (spec.more ?? 0), min = spec.rest ? spec.min ?? 0 : spec.sig.length;
    if (args.length < min || (!spec.rest && args.length > max)) { bad(`${l.cmd} takes ${spec.rest ? `at least ${min}` : min === max ? min : `${min} to ${max}`} arguments`); continue; }
    const out: Arg[] = [];
    let failed = false;
    args.forEach((a, i) => {
      let slot: Slot = i < spec.sig.length ? spec.sig[i] : spec.rest ?? 'val';
      // a circle's second argument is a point on it, or a radius
      if (spec.kind === 'circle' && i === 1 && made.has(a)) slot = 'point';
      if (slot === 'str') { const m = /^"(.*)"$/s.exec(a); if (m) out.push({ str: m[1] }); else { bad(`text goes in quotes: ${a}`); failed = true; } }
      else if (slot === 'expr') out.push({ expr: normalize(a) });
      else if (slot === 'data') {
        const d = a.startsWith('[') && a.endsWith(']') ? parseData(splitArgs(a.slice(1, -1))) : lists.get(a) ?? `unknown list ${a}`;
        if (typeof d === 'string') { bad(d); failed = true; } else out.push({ pts: d.pts });
      }
      else if (slot === 'point' || slot === 'line' || slot === 'path' || slot === 'fn') {
        // a point may be written where it is used, as (x, y): it is made, unseen, just for this
        const xy = slot === 'point' ? /^\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*\)$/.exec(a) : null, px = xy && val(xy[1]), py = xy && val(xy[2]);
        if (px && py && !('num' in px && Number.isNaN(px.num)) && !('num' in py && Number.isNaN(py.num))) { // (numbers, or formulas in sliders)
          const pn = `_${++auto}`;
          ops.push({ name: pn, kind: 'point', args: [px, py], n: l.n, named: false, look: { ...look, hidden: true } });
          made.set(pn, 'point');
          out.push({ ref: pn });
          return;
        }
        const kind = made.get(a), word = { point: 'point', line: 'line', path: 'line, circle or curve', fn: 'function' }[slot];
        if (kind && kind !== 'list' && KIND_OF[slot].includes(kind)) out.push(spec.kind === 'riemann' && i === 0 ? { expr: formulas.get(a) ?? '' } : { ref: a });
        else { bad(kind ? `${a} is not a ${word}` : slot === 'point' ? `unknown point ${a}: use a point's name (make it first, like A = (1, 2)) or write it as (x, y)` : `unknown ${word} ${a}`); failed = true; }
      } else out.push(a ? val(a) : { num: NaN });
    });
    if (failed || out.some((a) => 'num' in a && Number.isNaN(a.num))) { if (!failed) bad('an argument is missing'); continue; }
    if (l.name && made.has(l.name)) { bad(`${l.name} is already used`); continue; }
    // a histogram is bars of the counts
    if (l.cmd === 'Histogram') {
      const d = out[0] as { pts: number[] }, values = d.pts.filter((_, i) => i % 2 === 1);
      const h = histogram(values, out[1] && 'num' in out[1] ? out[1].num : undefined);
      out.splice(0, out.length, { pts: h.pts }, { num: h.width * 0.95 });
    }
    const name = l.name ?? `_${++auto}`;
    if (spec.kind === 'functiongraph' && l.name && 'expr' in out[0]) formulas.set(l.name, out[0].expr);
    ops.push({ name, kind: spec.kind, args: out, n: l.n, named: !!l.name, look, ...(spec.kind === 'point' && out.every((a) => 'num' in a) && { free: true }) });
    made.set(name, spec.kind);
  }
  return { ops, problems, ...fit(fig.view, ops) };
}
