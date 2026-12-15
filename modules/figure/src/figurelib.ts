import '../../../node_modules/jsxgraph/distrib/jsxgraph.css';
import { host } from './host';

/**
 * The plotting library (JSXGraph), loaded only when a note has a figure, with what this app knows of its objects. Its own
 * typings are too loose to help, so these list just what the figure code touches.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

/** An object on a board (a point, a curve, a slider…). */
export interface JEl {
  id: string; elType: string; visProp: Record<string, Any>;
  X(): number; Y(): number; Value(): number; Radius(): number; setValue(v: number): void; setPosition(method: number, coords: number[]): void;
  on(event: string, fn: () => void): void; setAttribute(attrs: object): void; update(): void;
  point1?: JEl; point2?: JEl; center?: JEl; vertices?: JEl[]; points?: { usrCoords: number[] }[];
}
export interface JBoard {
  objectsList: JEl[]; renderer: { updateClipPathRect(w: number, h: number): void }; canvasWidth: number; canvasHeight: number; unitX: number; unitY: number; origin: { scrCoords: number[] };
  create(type: string, parents: unknown[], attrs?: object): Any;
  on(event: string, fn: (e: Any) => void): void; update(): void; removeObject(o: JEl): void;
  getBoundingBox(): number[]; setBoundingBox(box: number[], keepAspect: boolean): void; resizeContainer(w: number, h: number, a?: boolean, b?: boolean): void;
  zoomIn(x?: number, y?: number): void; zoomOut(x?: number, y?: number): void; moveOrigin(x: number, y: number): void; setAttribute(attrs: object): void;
  getUsrCoordsOfMouse(e: unknown): number[]; getMousePosition(e: unknown, i: number): number[]; getAllObjectsUnderMouse(e: unknown): JEl[];
}
/** The 3D view drawn on a board. */
export interface JSolid { board: JBoard; create(type: string, parents: unknown[], attrs?: object): Any; az_slide: JEl; el_slide: JEl }
export interface JLib {
  JSXGraph: { initBoard(box: HTMLElement, attrs: object): JBoard; freeBoard(board: JBoard): void };
  Options: Any; Coords: new (method: number, coords: number[], board: JBoard) => { usrCoords: number[] }; COORDS_BY_SCREEN: number; COORDS_BY_USER: number;
  createFunction(expr: string, board: JBoard, vars: string): Any;
}

let loaded: Promise<JLib> | undefined;
export const loadLibrary = () => (loaded ??= import('jsxgraph').then((m) => {
  const JXG = m.default as unknown as JLib;
  (globalThis as { katex?: unknown }).katex = host.katex;
  JXG.Options.jc.compile = false; // its formula compiler uses eval(), which the app does not allow; the interpreter does the same
  return JXG;
}));

export const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
export const SERIES = ['#e5484d', '#30a46c', '#f76b15', '#a78bfa', '#e5c07b', '#3e63dd'];
/** The theme's colors, set as the library's defaults before a board is made. */
export function applyTheme(JXG: JLib) {
  const text = css('--text', '#ddd'), muted = css('--muted', '#889'), accent = css('--accent', '#8ab4ff');
  const O = JXG.Options, set = (o: Any, v: object) => o && Object.assign(o, v);
  set(O.axis, { strokeColor: muted, highlightStrokeColor: muted });
  set(O.axis.ticks, { strokeColor: muted });
  set(O.axis.ticks.label, { strokeColor: muted });
  set(O.grid, { strokeColor: muted, strokeOpacity: 0.25, highlightStrokeColor: muted });
  // text is drawn as SVG, not as HTML on top of the board: moving the view then costs a sixth as much (a figure with many named points)
  set(O.text, { strokeColor: text, highlightStrokeColor: text, display: 'internal' });
  set(O.label, { strokeColor: text, highlightStrokeColor: text, display: 'internal' }); // (names of points and other objects)
  for (const k of ['point', 'glider', 'midpoint']) set(O[k], { strokeColor: accent, fillColor: accent, highlightStrokeColor: accent, highlightFillColor: accent });
  for (const k of ['line', 'segment', 'circle', 'curve', 'functiongraph']) set(O[k], { strokeColor: accent, highlightStrokeColor: accent });
  set(O.polygon, { fillColor: accent, fillOpacity: 0.12, highlightFillColor: accent, highlightFillOpacity: 0.18 });
  set(O.polygon.borders, { strokeColor: accent });
  // the coordinates shown beside the pointer: always to the hundredths (the default adds digits as the view zooms in)
  for (const k of ['point', 'glider', 'midpoint', 'intersection', 'curve', 'functiongraph', 'line', 'segment', 'circle', 'point3d']) set(O[k], { infoboxDigits: 2 });
  set(O.infobox, { digits: 2 });
  set(O.slider, { strokeColor: muted, fillColor: accent, highlightStrokeColor: muted });
}

/** The heatmap's colors from low (0) to high (1): dark purple through teal and green to yellow, readable on light and dark pages alike. */
const HEAT = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
export function heatColor(t: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, t)) * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(x)), f = x - i;
  return [0, 1, 2].map((k) => Math.round(HEAT[i][k] + (HEAT[i + 1][k] - HEAT[i][k]) * f)) as [number, number, number];
}

/** A color named in a figure, as the theme's own color when it is one of those. */
export const paint = (col: string) => (col === 'text' ? css('--text', '#ddd') : col === 'accent' ? css('--accent', '#8ab4ff') : col);

/** The look of the 3D box: no white walls, quiet grid, the theme's colors. */
export function look3() {
  const muted = css('--muted', '#889'), text = css('--text', '#ddd'), name = { strokeColor: muted };
  const wall = { strokeColor: muted, fillColor: muted, polyhedron: { strokeColor: muted, strokeOpacity: 0.35, fillOpacity: 0.07, fillColorArray: [muted], shader: { enabled: false } } };
  return {
    projection: 'central', axesPosition: 'center',
    xPlaneRear: wall, yPlaneRear: wall, zPlaneRear: wall, xPlaneFront: { visible: false }, yPlaneFront: { visible: false }, zPlaneFront: { visible: false },
    xAxis: { strokeColor: muted, label: name }, yAxis: { strokeColor: muted, label: name }, zAxis: { strokeColor: muted, label: name }
  };
}
