import type { Op } from '../figurebuild';

/**
 * What a figure's list says under each command besides its text: where a point is, how long a segment, a circle's center and
 * radius, an ellipse's eccentricity... worked out from the objects on the board, so it follows them as they are dragged.
 */
type Any = any; // (the plotting library's objects are loosely typed)
type Pt = [number, number];

const num = (v: number) => String(Number(v.toFixed(2)));
const at = (x: number, y: number) => `(${num(x)}, ${num(y)})`;
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Area and perimeter of a polygon given by its corners in order. */
export function polygonStats(p: Pt[]): { area: number; perimeter: number } {
  let twice = 0, perimeter = 0;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; twice += a[0] * b[1] - b[0] * a[1]; perimeter += dist(a, b); });
  return { area: Math.abs(twice) / 2, perimeter };
}
/** The ellipse with foci `f1`, `f2` through `p`: its center, semi-axes and eccentricity; null when `p` is inside the foci. */
export function ellipseStats(f1: Pt, f2: Pt, p: Pt): { center: Pt; a: number; b: number; e: number } | null {
  const a = (dist(p, f1) + dist(p, f2)) / 2, c = dist(f1, f2) / 2;
  if (!(a > c) || a === 0) return null;
  return { center: [(f1[0] + f2[0]) / 2, (f1[1] + f2[1]) / 2], a, b: Math.sqrt(a * a - c * c), e: c / a };
}

/** A short description of what a command made (empty when there is nothing worth saying). `made` holds the objects by name. */
export function describe(op: Op, el: Any, made: Map<string, Any>): string {
  const ref = (i: number): Any => made.get((op.args[i] as { ref: string }).ref);
  const xy = (o: Any): Pt => [o.X(), o.Y()];
  try {
    switch (op.kind) {
      case 'point': case 'midpoint': case 'intersect': case 'glider': return at(el.X(), el.Y());
      case 'segment': return `length ${num(dist(xy(ref(0)), xy(ref(1))))}`;
      case 'vector': { const a = xy(ref(0)), b = xy(ref(1)); return `length ${num(dist(a, b))} · angle ${num((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI)}°`; }
      case 'line': case 'ray': { const a = xy(ref(0)), b = xy(ref(1)); return b[0] === a[0] ? 'vertical' : `slope ${num((b[1] - a[1]) / (b[0] - a[0]))}`; }
      case 'circle': { const c = el.center, r = el.Radius(); return `center ${at(c.X(), c.Y())} · radius ${num(r)} · area ${num(Math.PI * r * r)}`; }
      case 'ellipse': { const s = ellipseStats(xy(ref(0)), xy(ref(1)), xy(ref(2))); return s ? `center ${at(...s.center)} · a ${num(s.a)} · b ${num(s.b)} · e ${num(s.e)}` : ''; }
      case 'polygon': { const s = polygonStats(op.args.map((_, i) => xy(ref(i)))); return `${op.args.length} sides · area ${num(s.area)} · perimeter ${num(s.perimeter)}`; }
      case 'angle': return `${num((el.Value() * 180) / Math.PI)}°`;
      case 'scatter': case 'plot': return `${((op.args[0] as { pts: number[] }).pts.length / 2)} points`;
      case 'bars': return `${((op.args[0] as { pts: number[] }).pts.length / 2)} bars`;
    }
  } catch { /* an object not ready: say nothing */ }
  return '';
}
