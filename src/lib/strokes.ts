/**
 * The geometry of a pen stroke: cleaning saved strokes, thinning and drawing them, and finding what the eraser touches.
 * Pure, and shared: the sketch module and the pen marks on text both use it, and modules get it from the host.
 */
export type Stroke = {
  /** `text` (follows the theme), `accent`, or a #rrggbb color. */
  color: string;
  /** Line width in pixels. */
  w: number;
  /** A highlighter stroke: wide and see-through. */
  hl?: boolean;
  /** x, y, x, y … in pixels. */
  pts: number[];
};
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const COLOR = /^(text|accent|#[0-9a-fA-F]{6})$/;

/** A stroke read from saved data; null when it makes no sense. */
export function cleanStroke(s: any): Stroke | null {
  if (!s || !Array.isArray(s.pts) || s.pts.length < 2 || !s.pts.every((n: unknown) => typeof n === 'number' && Number.isFinite(n))) return null;
  return { color: COLOR.test(s.color) ? s.color : 'text', w: Math.min(40, Math.max(1, num(s.w, 2))), ...(s.hl === true && { hl: true }), pts: s.pts.slice(0, s.pts.length - (s.pts.length % 2)) };
}


export const round1 = (n: number) => Math.round(n * 10) / 10;

/** Ramer–Douglas–Peucker: drops points that are within `eps` of the line between their neighbors. */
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
