import { COMMANDS } from './figuretools';
import { el } from './host';

/** The glossary: every command a figure understands, what it does and one way to write it. Opened from the sidebar. */
type Entry = { name: string; does: string; example: string };
type Section = { title: string; entries: Entry[] };

export const GLOSSARY: Section[] = [
  { title: 'Functions & points', entries: [
    { name: 'Function', does: 'Graphs y as a formula in x. Write f(x) = … or y = …', example: 'f(x) = sin(x) / x' },
    { name: 'Point', does: 'A point, which you can drag. Others can use it by name.', example: 'A = (1, 2)' },
    { name: 'Slider', does: 'A number you drag in the list; formulas can use its name.', example: 'a = Slider(0, 5, 1, 0.1)' },
    { name: 'Text', does: 'Puts words on the figure at a position.', example: 'Text(1, 2, "hello")' }
  ] },
  { title: 'Lines & shapes', entries: [
    { name: 'Segment', does: 'A straight piece between two points (its length is shown).', example: 'Segment(A, B)' },
    { name: 'Line', does: 'An endless line through two points.', example: 'Line(A, B)' },
    { name: 'Ray', does: 'A line that starts at one point and goes through another.', example: 'Ray(A, B)' },
    { name: 'Vector', does: 'An arrow from one point to another.', example: 'Vector(A, B)' },
    { name: 'Circle', does: 'A circle from a center and a radius, or a point it passes through.', example: 'Circle((1, 2), 3)' },
    { name: 'Ellipse', does: 'All points whose distances to two foci add up to that of a third point.', example: 'Ellipse(F1, F2, P)' },
    { name: 'Polygon', does: 'A closed shape through three or more corners (area and perimeter shown).', example: 'Polygon(A, B, C, D)' },
    { name: 'Arc', does: 'Part of a circle, from one point to another around a center.', example: 'Arc(O, A, B)' }
  ] },
  { title: 'Constructions', entries: [
    { name: 'Midpoint', does: 'The point halfway between two points.', example: 'Midpoint(A, B)' },
    { name: 'Perpendicular', does: 'The line through a point at right angles to another line.', example: 'Perpendicular(P, l)' },
    { name: 'Parallel', does: 'The line through a point that never meets another line.', example: 'Parallel(P, l)' },
    { name: 'Bisector', does: 'The line that splits an angle in two.', example: 'Bisector(A, B, C)' },
    { name: 'Intersect', does: 'Where two objects cross.', example: 'Intersect(f, g)' },
    { name: 'Angle', does: 'Marks and measures the angle at the middle point.', example: 'Angle(A, B, C)' },
    { name: 'Glider', does: 'A point that is dragged but stays on an object.', example: 'Glider(c)' }
  ] },
  { title: 'Curves, areas & data', entries: [
    { name: 'Curve', does: 'A curve drawn from x(t) and y(t) as t runs between two numbers.', example: 'Curve(2cos(t), sin(t), 0, 2pi)' },
    { name: 'Fill', does: 'Shades the area under a function between two x values.', example: 'Fill(f, 0, 2)' },
    { name: 'Riemann', does: 'Draws bars under a function to estimate its area.', example: 'Riemann(f, 8, 0, 4)' },
    { name: 'Scatter', does: 'Dots for a list of numbers or (x, y) pairs.', example: 'Scatter([(1, 2), (2, 3), (3, 5)])' },
    { name: 'Plot', does: 'The same list joined by a line.', example: 'Plot([1, 4, 9, 16])' },
    { name: 'Bars', does: 'A bar chart of a list of numbers.', example: 'Bars([3, 5, 2])' },
    { name: 'Histogram', does: 'Counts how many values fall in each bin.', example: 'Histogram([1, 2, 2, 3, 3, 3])' }
  ] },
  { title: '3D (a figure with a z)', entries: [
    { name: 'Surface', does: 'A surface z = f(x, y).', example: 'z = x^2 - y^2' },
    { name: 'ParamSurface', does: 'A surface from x(u, v), y(u, v), z(u, v) with the range of u and v.', example: 'ParamSurface(2cos(u)sin(v), 2sin(u)sin(v), 2cos(v), 0, 2pi, 0, pi)' },
    { name: 'Curve3', does: 'A curve in space from x(t), y(t), z(t).', example: 'Curve3(cos(t), sin(t), t/4, 0, 8pi)' },
    { name: 'Sphere', does: 'A sphere from a center and a radius.', example: 'Sphere((0, 0, 0), 2)' },
    { name: 'Plane', does: 'The flat sheet through three points.', example: 'Plane(A, B, C)' }
  ] }
];

/** Fills `root` with the glossary. */
export function mountGlossary(root: HTMLElement): void {
  root.classList.add('fig-gloss');
  el('p', 'fig-gloss-note', root).textContent = 'Each line of a figure is a command. Settings go after it in braces: {color=red, dashed}.';
  for (const sec of GLOSSARY) {
    el('h4', 'fig-gloss-h', root).textContent = sec.title;
    for (const e of sec.entries) {
      const item = el('div', 'fig-gloss-item', root);
      el('b', '', item).textContent = e.name;
      const sig = COMMANDS.find((c) => c.name === e.name)?.sig;
      if (sig) el('span', 'fig-gloss-sig', item).textContent = `(${sig})`;
      el('p', 'fig-gloss-does', item).textContent = e.does;
      el('code', 'fig-gloss-ex', item).textContent = e.example;
    }
  }
}
