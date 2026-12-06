import { normalise } from './expr';
import { numberOf, type Figure, type Problem } from './figure';

/**
 * What to draw for a figure, worked out without the drawing library: each object with what it is made of. Whoever draws it
 * (see `format/figure.ts`) turns a `ref` into the object of that name, a `num` into a number, and an `expr` into a formula.
 */
export type Arg = { ref: string } | { num: number } | { expr: string } | { str: string };
export type Kind = 'point' | 'functiongraph' | 'curve' | 'segment' | 'line' | 'ray' | 'vector' | 'circle' | 'polygon' | 'midpoint' | 'slider' | 'text'
  | 'perpendicular' | 'parallel' | 'bisector' | 'intersect' | 'angle' | 'arc' | 'ellipse' | 'glider';
/** How an object looks, from the settings after its command. */
export type Look = { color?: string; dash?: boolean; width?: number; size?: number; fill?: string; label?: boolean; hidden?: boolean };
export type Op = { name: string; kind: Kind; args: Arg[]; /** the line it came from */ n: number; look: Look;
  /** A point with plain numbers for coordinates, which can be dragged (and written back). */ free?: boolean; /** Not drawn (a plain number, kept for formulas). */ hidden?: boolean; named: boolean };
export type Plan = { ops: Op[]; problems: Problem[] };

/** What an argument must be: a point, a straight thing, anything with a path (lines, circles, curves), a number or formula. */
type Slot = 'point' | 'line' | 'path' | 'val' | 'expr' | 'str';
const LINES: Kind[] = ['segment', 'line', 'ray', 'vector', 'perpendicular', 'parallel', 'bisector'];
const POINTS: Kind[] = ['point', 'midpoint', 'intersect', 'glider'];
const PATHS: Kind[] = [...LINES, 'circle', 'arc', 'ellipse', 'functiongraph', 'curve'];
const KIND_OF: Record<string, Kind[]> = { point: POINTS, line: LINES, path: PATHS };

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
  Glider: { kind: 'glider', sig: ['path'], more: 2 }
};
export const COMMANDS = Object.keys(SPEC);

export const COLORS: Record<string, string> = { red: '#e5484d', blue: '#3e63dd', green: '#30a46c', orange: '#f76b15', purple: '#a78bfa', yellow: '#e5c07b', pink: '#f783ac', gray: '#8b90c0', grey: '#8b90c0', text: 'text', accent: 'accent', black: 'text' };
const HEX = /^#[0-9a-fA-F]{6}$/;

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const val = (s: string): Arg => { const n = numberOf(s); return n === null ? { expr: normalise(s) } : { num: n }; };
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
  }
  return look;
}

/** Works out what a figure draws; lines that cannot be drawn are reported and skipped. */
export function planFigure(fig: Figure): Plan {
  const ops: Op[] = [], problems: Problem[] = [...fig.problems], made = new Map<string, Kind>();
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
    const spec = SPEC[l.cmd];
    if (!spec) { bad(`unknown command ${l.cmd}`); continue; }
    let args = l.args;
    if (spec.kind === 'curve' && args.length === 5 && IDENT.test(args[2])) args = [args[0], args[1], args[3], args[4]]; // Curve(x(t), y(t), t, a, b)
    const max = spec.sig.length + (spec.more ?? 0), min = spec.rest ? spec.min ?? 0 : spec.sig.length;
    if (args.length < min || (!spec.rest && args.length > max)) { bad(`${l.cmd} takes ${spec.rest ? `at least ${min}` : min === max ? min : `${min} to ${max}`} arguments`); continue; }
    const out: Arg[] = [];
    let failed = false;
    args.forEach((a, i) => {
      let slot: Slot = i < spec.sig.length ? spec.sig[i] : spec.rest ?? 'val';
      // a circle's second argument is a point on it, or a radius
      if (spec.kind === 'circle' && i === 1 && made.has(a)) slot = 'point';
      if (slot === 'str') { const m = /^"(.*)"$/s.exec(a); if (m) out.push({ str: m[1] }); else { bad(`text goes in quotes: ${a}`); failed = true; } }
      else if (slot === 'expr') out.push({ expr: normalise(a) });
      else if (slot === 'point' || slot === 'line' || slot === 'path') {
        const kind = made.get(a), word = { point: 'point', line: 'line', path: 'line, circle or curve' }[slot];
        if (kind && KIND_OF[slot].includes(kind)) out.push({ ref: a });
        else { bad(kind ? `${a} is not a ${word}` : `unknown ${word} ${a}`); failed = true; }
      } else out.push(a ? val(a) : { num: NaN });
    });
    if (failed || out.some((a) => 'num' in a && Number.isNaN(a.num))) { if (!failed) bad('an argument is missing'); continue; }
    if (l.name && made.has(l.name)) { bad(`${l.name} is already used`); continue; }
    const name = l.name ?? `_${++auto}`;
    ops.push({ name, kind: spec.kind, args: out, n: l.n, named: !!l.name, look, ...(spec.kind === 'point' && out.every((a) => 'num' in a) && { free: true }) });
    made.set(name, spec.kind);
  }
  return { ops, problems };
}
