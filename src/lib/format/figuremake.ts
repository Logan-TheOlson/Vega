import type { Figure } from '../figure';
import type { Arg, Op } from '../figurebuild';
import { css, paint, type JBoard, type JEl, type JLib, type JSolid } from './figurelib';

/** Drawing a figure's commands as objects on the board: one function for the flat board, one for the 3D view. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

/** What drawing a command needs to know of the figure around it. */
export interface Ctx {
  JXG: JLib; num: (a: Arg) => Any; coord: (a: Arg) => Any; ref: (a: Arg) => Any; pick: () => string;
  view: Figure['view']; frozen: boolean; // (points hold still while a tool is in hand, or when the figure is locked)
  color(c: string): void; saved(name: string): number | undefined; slider(def: SliderMade): void;
}
export type SliderMade = { n: number; name: string; lo: number; hi: number; step: number; value: number; sl: JEl };

/** What a command makes in the 3D view (`solid`). */
export function make3d(solid: JSolid, op: Op, c: Ctx): Any {
  const { look } = op, a = op.args, board = solid.board, { JXG } = c;
  const col = look.color ? paint(look.color) : c.pick();
  c.color(col);
  const line = { strokeColor: col, highlightStrokeColor: col, strokeWidth: look.width ?? 2, ...(look.dash && { dash: 2 }), withLabel: false, ...(look.hidden && { visible: false }) };
  const face = { ...line, fillColor: look.fill ? paint(look.fill) : col, fillOpacity: 0.35 };
  const f = (i: number, vars: string) => JXG.createFunction((a[i] as { expr: string }).expr, board, vars);
  const range = (i: number): [Any, Any] => [c.num(a[i]), c.num(a[i + 1])];
  switch (op.kind) {
    case 'point': return solid.create('point3d', [c.num(a[0]), c.num(a[1]), c.num(a[2])], { name: op.named ? op.name : '', withLabel: look.label ?? op.named, label: { strokeColor: css('--text', '#ddd') }, size: look.size ?? 3, fixed: !op.free || c.frozen, strokeColor: col, fillColor: col, highlightStrokeColor: col, highlightFillColor: col, ...(look.hidden && { visible: false }) });
    case 'segment': return solid.create('line3d', [c.ref(a[0]), c.ref(a[1])], { ...line, straightFirst: false, straightLast: false });
    case 'vector': return solid.create('line3d', [c.ref(a[0]), c.ref(a[1])], { ...line, straightFirst: false, straightLast: false, lastArrow: { type: 2, size: 6 } });
    case 'line': return solid.create('line3d', [c.ref(a[0]), c.ref(a[1])], line);
    case 'polygon': return solid.create('polygon3d', a.map(c.ref), { ...face, borders: { strokeColor: col } });
    case 'sphere': return solid.create('sphere3d', [c.ref(a[0]), c.num(a[1])], { ...line, strokeWidth: 1, fillColor: col, fillOpacity: 0.2 });
    case 'plane': { const [p, q, r] = a.map(c.ref); return solid.create('plane3d', [p, q, r], { ...face, strokeWidth: 1 }); }
    case 'surface': return solid.create('functiongraph3d', [f(0, 'x,y'), [c.view.x0, c.view.x1], [c.view.y0, c.view.y1]], { ...face, fillOpacity: 0, strokeWidth: 1, stepsU: 40, stepsV: 40 }); // (a mesh of lines: its fill would shade the open line between its rows, in strips)
    case 'curve3': return solid.create('curve3d', [f(0, 't'), f(1, 't'), f(2, 't'), [c.num(a[3]), c.num(a[4])]], { ...line, strokeWidth: look.width ?? 3 });
    case 'psurface': return solid.create('parametricsurface3d', [f(0, 'u,v'), f(1, 'u,v'), f(2, 'u,v'), range(3), range(5)], { ...face, fillOpacity: 0, strokeWidth: 1, stepsU: 40, stepsV: 40 });
    case 'text': return solid.create('text3d', [c.num(a[0]), c.num(a[1]), c.num(a[2]), (a[3] as { str: string }).str], { fontSize: 16, strokeColor: look.color ? paint(look.color) : css('--text', '#ddd') });
  }
}

/** What a command makes on the 2D board. */
export function make2d(board: JBoard, op: Op, c: Ctx): Any {
const { JXG } = c;
  const { look } = op, a = op.args;
  const name = { name: op.named ? op.name : '', withLabel: look.label ?? op.named };
  // how it looks: its own color, or the next in the series; then whatever the line asks for
  const style = (extra: Record<string, unknown> = {}, line = true) => {
    const col = look.color ? paint(look.color) : line ? c.pick() : undefined;
    if (col) c.color(col);
    return {
      ...(col && { strokeColor: col, highlightStrokeColor: col }), ...extra,
      ...(look.fill && { fillColor: paint(look.fill), fillOpacity: 0.25 }), ...(look.dash && { dash: 2 }),
      ...(look.width && { strokeWidth: look.width }), ...(look.hidden && { visible: false })
    };
  };
  const pointStyle = () => { const col = look.color && paint(look.color); if (col) c.color(col); return { ...name, size: look.size ?? 3, ...(col && { strokeColor: col, fillColor: col, highlightStrokeColor: col, highlightFillColor: col }), ...(look.hidden && { visible: false }) }; };
  const first = <T,>(r: T): T => (Array.isArray(r) ? r[0] : r); // (some constructions return the line and its helpers)
  switch (op.kind) {
    case 'point': return board.create('point', [c.coord(a[0]), c.coord(a[1])], { ...pointStyle(), fixed: !op.free || c.frozen, face: 'o' });
    case 'functiongraph': return board.create('functiongraph', [a[0] && 'expr' in a[0] ? a[0].expr : '', ...a.slice(1).map(c.num)], style({ strokeWidth: 2 }));
    case 'curve': return board.create('curve', [JXG.createFunction((a[0] as { expr: string }).expr, board, 't'), JXG.createFunction((a[1] as { expr: string }).expr, board, 't'), c.num(a[2]), c.num(a[3])], style({ strokeWidth: 2 }));
    case 'segment': return board.create('segment', [c.ref(a[0]), c.ref(a[1])], style({ strokeWidth: 2, withLabel: false }));
    case 'vector': return board.create('segment', [c.ref(a[0]), c.ref(a[1])], style({ strokeWidth: 2, withLabel: false, lastArrow: { type: 2, size: 6 } }));
    case 'line': return board.create('line', [c.ref(a[0]), c.ref(a[1])], style({ strokeWidth: 2, withLabel: false }));
    case 'ray': return board.create('line', [c.ref(a[0]), c.ref(a[1])], style({ strokeWidth: 2, withLabel: false, straightFirst: false }));
    case 'midpoint': return board.create('midpoint', [c.ref(a[0]), c.ref(a[1])], pointStyle());
    case 'circle': return board.create('circle', [c.ref(a[0]), 'ref' in a[1] ? c.ref(a[1]) : c.num(a[1])], style({ strokeWidth: 2, withLabel: false }));
    case 'polygon': return board.create('polygon', a.map(c.ref), { vertices: { withLabel: true }, ...style({}, false), ...(look.color && { fillColor: paint(look.color) }), borders: { strokeColor: look.color ? paint(look.color) : c.pick(), ...(look.dash && { dash: 2 }) } });
    case 'perpendicular': return first(board.create('perpendicular', [c.ref(a[1]), c.ref(a[0])], style({ strokeWidth: 2, withLabel: false })));
    case 'parallel': return first(board.create('parallel', [c.ref(a[1]), c.ref(a[0])], style({ strokeWidth: 2, withLabel: false })));
    case 'bisector': return first(board.create('bisector', [c.ref(a[0]), c.ref(a[1]), c.ref(a[2])], style({ strokeWidth: 2, withLabel: false })));
    case 'intersect': return board.create('intersection', [c.ref(a[0]), c.ref(a[1]), a[2] && 'num' in a[2] ? a[2].num : 0], pointStyle());
    case 'angle': return board.create('angle', [c.ref(a[0]), c.ref(a[1]), c.ref(a[2])], { ...name, withLabel: look.label ?? false, radius: 0.8, ...style({}, false) });
    case 'arc': return board.create('arc', [c.ref(a[0]), c.ref(a[1]), c.ref(a[2])], style({ strokeWidth: 2, withLabel: false }));
    case 'ellipse': return board.create('ellipse', [c.ref(a[0]), c.ref(a[1]), c.ref(a[2])], style({ strokeWidth: 2, withLabel: false }));
    case 'glider': return board.create('glider', [a[1] ? c.num(a[1]) : 0, a[2] ? c.num(a[2]) : 0, c.ref(a[0])], pointStyle());
    case 'scatter': {
      const d = (a[0] as { pts: number[] }).pts, col = look.color ? paint(look.color) : c.pick();
      c.color(col);
      // one marker per point is fine for a few hundred; more than that is drawn as a single curve of dots
      if (d.length <= 1000) { const g = d.map((_, i) => (i % 2 ? null : board.create('point', [d[i], d[i + 1]], { fixed: true, withLabel: false, size: look.size ?? 3, strokeColor: col, fillColor: col, highlightStrokeColor: col, highlightFillColor: col, ...(look.hidden && { visible: false }) }))).filter(Boolean); return g[0]; }
      const xs = d.filter((_, i) => i % 2 === 0), ys = d.filter((_, i) => i % 2 === 1);
      return board.create('curve', [xs, ys], { strokeColor: col, strokeWidth: (look.size ?? 3) * 2, lineCap: 'round', dash: 3 });
    }
    case 'plot': { const d = (a[0] as { pts: number[] }).pts; return board.create('curve', [d.filter((_, i) => i % 2 === 0), d.filter((_, i) => i % 2 === 1)], style({ strokeWidth: 2 })); }
    case 'bars': {
      const d = (a[0] as { pts: number[] }).pts, col = look.color ? paint(look.color) : c.pick();
      c.color(col);
      const chart = board.create('chart', [d.filter((_, i) => i % 2 === 0), d.filter((_, i) => i % 2 === 1)], { chartStyle: 'bar', width: a[1] && 'num' in a[1] ? a[1].num : 0.8, colors: [col], fillOpacity: 0.55, strokeColor: col });
      return Array.isArray(chart) ? chart[0] : chart;
    }
    case 'fill': return board.create('integral', [[c.num(a[1]), c.num(a[2])], c.ref(a[0])], { ...(look.color && { color: paint(look.color) }), label: { visible: false }, withLabel: false, curveLeft: { visible: false }, curveRight: { visible: false }, baseLeft: { visible: false }, baseRight: { visible: false }, ...(look.hidden && { visible: false }) });
    case 'riemann': return board.create('riemannsum', [JXG.createFunction((a[0] as { expr: string }).expr, board, 'x'), c.num(a[1]), 'left', c.num(a[2]), c.num(a[3])], { ...style({}, false), fillOpacity: 0.3 });
    case 'slider': {
      // the slider itself is a hidden holder of the value; the sliders pane has the one you move
      const [lo, hi, at, step = 0] = a.map((v) => ('num' in v ? v.num : 0));
      const sl = board.create('slider', [[0, 0], [1, 0], [lo, at, hi]], { name: op.name, visible: false, withLabel: false, ...(step > 0 && { snapWidth: step }) });
      const saved = c.saved(op.name);
      if (saved !== undefined && saved >= lo && saved <= hi) sl.setValue(saved);
      if (!op.hidden) c.slider({ n: op.n, name: op.name, lo, hi, step, value: sl.Value(), sl });
      return sl;
    }
    case 'text': {
      const s = (a[2] as { str: string }).str, tex = /^\$(.*)\$$/s.exec(s);
      return board.create('text', [c.num(a[0]), c.num(a[1]), tex ? tex[1] : s], { useKatex: !!tex, ...(tex && { display: 'html' }), fontSize: 16, fixed: true, ...(look.color && { strokeColor: paint(look.color) }) });
    }
  }
}
