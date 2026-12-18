import { withLocked } from './figure';
import { ellipseStats, polygonStats } from './figureinfo';
import { fromLatex, rowTex, toTex } from './figuretex';
import { isHeader, moveBlock, fieldsOf, fromFields, suggest, template, layoutOf, helpFor } from './figuretools';
import { rowsOf, setRow, toggleHidden, withColor } from './figuretools';
import { describe, expect, it } from 'vitest';
import { findFigures, withFlag, movePoint, newFigureText, niceStep, parseFigure, splitArgs, tidy } from './figure';
import { normalize } from './expr';
import { histogram, parseData, planFigure } from './figurebuild';

describe('finding figures', () => {
  it('finds a block and its body', () => {
    const text = 'before\n\n```figure\nA = (1, 2)\nB = (3, 4)\n```\n\nafter';
    const [f] = findFigures(text);
    expect(f.body).toBe('A = (1, 2)\nB = (3, 4)');
    expect(text.slice(f.bodyFrom, f.bodyTo)).toBe(f.body);
    expect(text.slice(f.from, f.to).startsWith('```figure')).toBe(true);
    expect(text.slice(f.to)).toBe('\n\nafter');
  });
  it('finds an empty one and several', () => {
    expect(findFigures('```figure\n\n```')[0].body).toBe('');
    expect(findFigures('```figure\nA = (0,0)\n```\n\n```figure\nB = (1,1)\n```')).toHaveLength(2);
    expect(findFigures('```js\nnope\n```')).toEqual([]);
  });
  it('makes a starter that reads back clean', () => {
    const [f] = findFigures(newFigureText());
    const fig = parseFigure(f.body);
    expect(fig.problems).toEqual([]);
    expect(fig.lines.map((l) => l.cmd)).toEqual(['Function', 'Point', 'Point', 'Segment']);
  });
});

describe('reading', () => {
  it('splits arguments outside brackets and quotes', () => {
    expect(splitArgs('1, f(2, 3), "a, b", [1,2]')).toEqual(['1', 'f(2, 3)', '"a, b"', '[1,2]']);
  });
  it('reads the view', () => {
    const { view, problems } = parseFigure('view: -3..9, -2..5, h=400, nogrid, equal');
    expect(problems).toEqual([]);
    expect(view).toMatchObject({ x0: -3, x1: 9, y0: -2, y1: 5, h: 400, grid: false, axes: true, equal: true });
  });
  it('limits the height and rejects a backwards range', () => {
    expect(parseFigure('view: h=99999').view.h).toBe(1000);
    expect(parseFigure('view: 5..1').problems).toHaveLength(1);
  });
  it('reads the forms of a line', () => {
    const { lines, problems } = parseFigure('A = (1, 2)\nB = Point(3, 4)\nf(x) = x^2\ny = 2x\ns = Segment(A, B)\nSegment(A, B)\nr = 3');
    expect(problems).toEqual([]);
    expect(lines.map((l) => [l.name, l.cmd, l.args])).toEqual([
      ['A', 'Point', ['1', '2']], ['B', 'Point', ['3', '4']], ['f', 'Function', ['x^2']], [null, 'Function', ['2x']],
      ['s', 'Segment', ['A', 'B']], [null, 'Segment', ['A', 'B']], ['r', 'Number', ['3']]
    ]);
  });
  it('skips comments and blank lines, and keeps the line numbers', () => {
    const { lines } = parseFigure('# note\n\nA = (1, 2)');
    expect(lines[0].n).toBe(3);
  });
  it('reports a line that makes no sense and keeps the rest', () => {
    const fig = parseFigure('A = (1, 2\nB = (1, 2)\n???\nC = (1)');
    expect(fig.lines.map((l) => l.name)).toEqual(['B']);
    expect(fig.problems.map((p) => p.n)).toEqual([1, 3, 4]);
  });
});

describe('writing', () => {
  it('moves a free point and keeps its style', () => {
    expect(movePoint('A = (1, 2)\nB = Point(3, 4)', 'B', 5.123456, -1)).toBe('A = (1, 2)\nB = Point(5.12, -1)');
    expect(movePoint('A = (1, 2)', 'A', 0, 0)).toBe('A = (0, 0)');
    expect(movePoint('A = (1, 2, 3)', 'A', 0, 0.5, 0.01, 2)).toBe('A = (0, 0.5, 2)');
    expect(movePoint('A = (1, 2, 3)', 'A', 0, 0)).toBeNull(); // (a 3D point needs its z)
  });
  it('leaves a point that is worked out alone', () => {
    expect(movePoint('a = Slider(0,1,0.5)\nA = (a, 2)', 'A', 1, 1)).toBeNull();
    expect(movePoint('A = (1, 2)', 'Z', 1, 1)).toBeNull();
  });
  it('rounds to the precision of the view', () => {
    expect(tidy(1.23456, 0.1)).toBe('1.23');
    expect(tidy(1.23456, 0.001)).toBe('1.2346');
    expect(tidy(100.4, 10)).toBe('100');
  });
  it('sets the height', () => {
  });
});

describe('formulas', () => {
  it('adds the multiplication that was left out', () => {
    expect(normalize('2x^2 - 3')).toBe('2*x^2 - 3');
    expect(normalize('3(x+1)')).toBe('3*(x+1)');
    expect(normalize('(x+1)(x-1)')).toBe('(x+1)*(x-1)');
    expect(normalize('2sin(x)')).toBe('2*sin(x)');
    expect(normalize('1.5x')).toBe('1.5*x');
  });
  it('leaves numbers, names with digits and exponents alone', () => {
    expect(normalize('x1 + 2')).toBe('x1 + 2');
    expect(normalize('f2(x)')).toBe('f2(x)');
    expect(normalize('2e3 + 1')).toBe('2e3 + 1');
  });
  it('spells constants and logarithms for the library', () => {
    expect(normalize('sin(pi)')).toBe('sin(PI)');
    expect(normalize('2π')).toBe('2*PI');
    expect(normalize('ln(x)')).toBe('log(x)');
  });
});

describe('planning', () => {
  const plan = (body: string) => planFigure(parseFigure(body));
  it('lists the objects in order, with what they are made of', () => {
    const { ops, problems } = plan('A = (1, 2)\nB = (4, 0)\ns = Segment(A, B)\nM = Midpoint(A, B)\nc = Circle(M, A)\nf(x) = 2x');
    expect(problems).toEqual([]);
    expect(ops.map((o) => [o.name, o.kind])).toEqual([['A', 'point'], ['B', 'point'], ['s', 'segment'], ['M', 'midpoint'], ['c', 'circle'], ['f', 'functiongraph']]);
    expect(ops[2].args).toEqual([{ ref: 'A' }, { ref: 'B' }]);
    expect(ops[0].free).toBe(true);
    expect(ops[5].args).toEqual([{ expr: '2*x' }]);
  });
  it('lets a circle take a point or a radius', () => {
    const { ops, problems } = plan('A = (0, 0)\nc = Circle(A, 3)\nd = Circle(A, r)');
    expect(problems.map((p) => p.n)).toEqual([]);
    expect(ops[1].args).toEqual([{ ref: 'A' }, { num: 3 }]);
    expect(ops[2].args).toEqual([{ ref: 'A' }, { expr: 'r' }]);
  });
  it('a point worked out from a slider is not free', () => {
    const { ops } = plan('a = Slider(0, 5, 1)\nA = (a, 2a)');
    expect(ops[0].kind).toBe('slider');
    expect(ops[1].free).toBeUndefined();
    expect(ops[1].args).toEqual([{ expr: 'a' }, { expr: '2*a' }]);
  });
  it('reads curves with or without the variable', () => {
    for (const line of ['Curve(cos(t), sin(t), 0, 6)', 'Curve(cos(t), sin(t), t, 0, 6)']) {
      expect(plan(line).ops[0].args).toEqual([{ expr: 'cos(t)' }, { expr: 'sin(t)' }, { num: 0 }, { num: 6 }]);
    }
  });
  it('keeps a plain number for formulas', () => {
    const { ops } = plan('k = 3');
    expect(ops[0]).toMatchObject({ name: 'k', kind: 'slider', hidden: true });
  });
  it('names objects that have no name', () => {
    const { ops } = plan('A = (0,0)\nB = (1,1)\nSegment(A, B)\nCircle(A, B)');
    expect(ops.slice(2).map((o) => [o.name, o.named])).toEqual([['_1', false], ['_2', false]]);
  });
  it('reports what cannot be drawn and carries on', () => {
    const { ops, problems } = plan('A = (0, 0)\ns = Segment(A, Z)\nA = (1, 1)\nq = Wobble(A)\nSegment(A)\nt = Text(0, 0, hello)\nok = (2, 2)');
    expect(ops.map((o) => o.name)).toEqual(['A', 'ok']);
    expect(problems.map((p) => p.n)).toEqual([2, 3, 4, 5, 6]);
    expect(problems[0].message).toMatch(/unknown point Z/);
    expect(problems[1].message).toMatch(/already used/);
  });
  it('wants a polygon to have three corners', () => {
    expect(plan('A=(0,0)\nB=(1,0)\nPolygon(A, B)').problems).toHaveLength(1);
    expect(plan('A=(0,0)\nB=(1,0)\nC=(0,1)\nPolygon(A, B, C)').ops.at(-1)!.args).toHaveLength(3);
  });
  it('a segment cannot join something that is not a point', () => {
    expect(plan('A=(0,0)\nf(x)=x\nSegment(A, f)').problems[0].message).toMatch(/not a point/);
  });
});

describe('constructions', () => {
  const plan = (body: string) => planFigure(parseFigure(body));
  const base = 'A = (0, 0)\nB = (4, 0)\nC = (2, 3)\n';
  it('makes lines through a point, and where things cross', () => {
    const { ops, problems } = plan(base + 's = Segment(A, B)\np = Perpendicular(C, s)\nq = Parallel(C, s)\nc = Circle(C, A)\nX = Intersect(p, s)\nY = Intersect(c, s, 1)');
    expect(problems).toEqual([]);
    expect(ops.slice(3).map((o) => o.kind)).toEqual(['segment', 'perpendicular', 'parallel', 'circle', 'intersect', 'intersect']);
    expect(ops.at(-1)!.args).toEqual([{ ref: 'c' }, { ref: 's' }, { num: 1 }]);
  });
  it('a worked-out point can be used like any other', () => {
    const { problems } = plan(base + 's = Segment(A, B)\np = Perpendicular(C, s)\nX = Intersect(p, s)\nt = Segment(X, C)\nM = Midpoint(X, C)\nu = Segment(M, A)');
    expect(problems).toEqual([]);
  });
  it('measures and splits angles, makes arcs and ellipses', () => {
    const { ops, problems } = plan(base + 'a = Angle(A, B, C)\nb = Bisector(A, B, C)\nd = Arc(A, B, C)\ne = Ellipse(A, B, C)');
    expect(problems).toEqual([]);
    expect(ops.slice(3).map((o) => o.kind)).toEqual(['angle', 'bisector', 'arc', 'ellipse']);
  });
  it('puts a point on something that it can slide along', () => {
    const { ops, problems } = plan('c = Circle((0,0), 1)\nf(x) = x^2\nA = (0,0)\nd = Circle(A, 2)\nG = Glider(d)\nH = Glider(d, 1, 1)');
    expect(problems).toEqual([]); // (a center written as coordinates is fine)
    expect(ops.at(-1)!.args).toHaveLength(3);
    expect(ops.at(-2)!.args).toEqual([{ ref: 'd' }]);
  });
  it('says what kind of thing an argument has to be', () => {
    expect(plan(base + 'Perpendicular(C, A)').problems[0].message).toMatch(/A is not a line/);
    expect(plan(base + 'Angle(A, B, nope)').problems[0].message).toMatch(/unknown point nope/);
    expect(plan(base + 's = Segment(A, B)\nIntersect(s, C)').problems[0].message).toMatch(/C is not a line, circle or curve/);
  });
});

describe('looks', () => {
  const plan = (body: string) => planFigure(parseFigure(body));
  it('reads settings after a command', () => {
    const { ops, problems } = plan('A = (0, 0) {color=red, size=5}\nB = (1, 1)\ns = Segment(A, B) {color=#336699, dashed, width=3, nolabel}\nf(x) = x^2 {hidden}');
    expect(problems).toEqual([]);
    expect(ops[0].look).toEqual({ color: '#e5484d', size: 5 });
    expect(ops[2].look).toEqual({ color: '#336699', dash: true, width: 3, label: false });
    expect(ops[3].look).toEqual({ hidden: true });
  });
  it('does not mistake braces in a formula for settings', () => {
    const { lines } = parseFigure('f(x) = x^{2}\nText(1, 1, "$x^{2}$")');
    expect(lines[0].args).toEqual(['x^{2}']);
    expect(lines[0].style).toEqual({});
    expect(lines[1].args[2]).toBe('"$x^{2}$"');
  });
  it('says what is wrong with a setting and still draws', () => {
    const { ops, problems } = plan('A = (0, 0) {color=chartreuse, size=99}');
    expect(ops).toHaveLength(1);
    expect(problems.map((p) => p.n)).toEqual([1, 1]);
  });
  it('moving a point keeps its settings', () => {
    expect(movePoint('A = (1, 2) {color=red}', 'A', 3, 4)).toBe('A = (3, 4) {color=red}');
  });
});

describe('data', () => {
  const plan = (body: string) => planFigure(parseFigure(body));
  it('reads numbers and pairs', () => {
    expect(parseData(['3', '5', '4'])).toEqual({ pts: [1, 3, 2, 5, 3, 4], pairs: false });
    expect(parseData(['(1, 2)', '(3.5, -1)'])).toEqual({ pts: [1, 2, 3.5, -1], pairs: true });
    expect(parseData(['1', 'x'])).toMatch(/not a number/);
    expect(parseData(['(1, a)'])).toMatch(/not a pair of numbers/);
    expect(parseData([])).toMatch(/empty/);
  });
  it('takes a named list or one written in place', () => {
    const { ops, problems } = plan('d = [(1, 2), (2, 4)]\nScatter(d)\nPlot([1, 4, 9])\nBars(d, 0.5)');
    expect(problems).toEqual([]);
    expect(ops.map((o) => o.kind)).toEqual(['scatter', 'plot', 'bars']);
    expect(ops[2].args).toEqual([{ pts: [1, 2, 2, 4] }, { num: 0.5 }]);
  });
  it('reports a list that is not there or is not valid', () => {
    const { problems } = plan('Scatter(nope)\nbad = [1, x]\n[1, 2]');
    expect(problems.map((p) => p.n)).toEqual([1, 2, 3]);
  });
  it('counts values into bins', () => {
    const h = histogram([1, 1, 2, 3, 3, 3, 4, 5], 4);
    expect(h.width).toBe(1);
    expect(h.pts.filter((_, i) => i % 2 === 1)).toEqual([2, 1, 3, 2]);
    expect(histogram([5, 5, 5], 3).pts.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b)).toBe(3);
  });
  it('makes a histogram into bars', () => {
    const { ops } = plan('Histogram([1, 2, 2, 3, 3, 3], 3)');
    expect(ops[0].kind).toBe('bars');
    expect((ops[0].args[1] as { num: number }).num).toBeCloseTo(0.633, 2);
  });
  it('fits the view to the data unless ranges are given', () => {
    const fitted = plan('Scatter([(0, 0), (10, 5)])').view;
    expect(fitted.x0).toBeLessThan(0);
    expect(fitted.x1).toBeGreaterThan(10);
    expect(fitted.y1).toBeGreaterThan(5);
    expect(plan('view: -1..1, -1..1\nScatter([(0, 0), (10, 5)])').view.x1).toBe(1);
    expect(plan('f(x) = x').view.x1).toBe(6);
  });
  it('bars start from zero', () => {
    const v = plan('Bars([3, 4])').view;
    expect(v.y0).toBeLessThan(0);
    expect(v.y1).toBeGreaterThan(4);
  });
  it('fills under a function and sums rectangles', () => {
    const { ops, problems } = plan('f(x) = x^2\nFill(f, 0, 2)\nRiemann(f, 6, 0, 2)\nFill(g, 0, 1)');
    expect(ops.map((o) => o.kind)).toEqual(['functiongraph', 'fill', 'riemann']);
    expect(ops[1].args[0]).toEqual({ ref: 'f' });
    expect(ops[2].args[0]).toEqual({ expr: 'x^2' });
    expect(problems.map((p) => p.n)).toEqual([4]);
  });
  it('reads labels, a title and a name for the legend', () => {
    const fig = parseFigure('view: xlabel="time (s)", ylabel="y, m", title="A, B", nolegend\nf(x) = x {name="speed, fast"}');
    expect(fig.view).toMatchObject({ xlabel: 'time (s)', ylabel: 'y, m', title: 'A, B', legend: false });
    expect(planFigure(fig).ops[0].look.name).toBe('speed, fast');
  });
});

describe('tick spacing', () => {
  it('picks 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(10)).toBe(2);
    expect(niceStep(12)).toBe(2);
    expect(niceStep(100)).toBe(20);
    expect(niceStep(5.3, 5)).toBe(1);
    expect(niceStep(0.8)).toBe(0.1);
    expect(niceStep(0)).toBe(1);
  });
});

describe('3D', () => {
  const plan = (body: string) => planFigure(parseFigure(body));
  it('reads the 3D view and its third range', () => {
    const { view } = parseFigure('view: 3d, -1..1, -2..2, 0..5');
    expect(view).toMatchObject({ d3: true, x0: -1, x1: 1, y0: -2, y1: 2, z0: 0, z1: 5 });
    expect(parseFigure('view: -1..1').view.d3).toBe(false);
  });
  it('reads surfaces, and points with three coordinates', () => {
    const { lines, problems } = parseFigure('view: 3d\nz = x^2 - y^2\nf(x, y) = sin(x)\nA = (1, 2, 3)');
    expect(problems).toEqual([]);
    expect(lines.map((l) => [l.name, l.cmd, l.args.length])).toEqual([[null, 'Surface', 1], ['f', 'Surface', 1], ['A', 'Point', 3]]);
  });
  it('plans solids', () => {
    const { ops, problems } = plan('view: 3d\nA = (0, 0, 0)\nB = (1, 2, 3)\ns = Segment(A, B)\nSphere(A, 2)\nPlane(A, B, A)\nz = x*y\nCurve3(cos(t), sin(t), t, 0, 6)\nParamSurface(u, v, u*v, 0, 1, 0, 1)\nText(0, 0, 0, "o")');
    expect(problems).toEqual([]);
    expect(ops.map((o) => o.kind)).toEqual(['point', 'point', 'segment', 'sphere', 'plane', 'surface', 'curve3', 'psurface', 'text']);
    expect(ops[0].free).toBe(true); // (3D points can be dragged and are written back)
  });
  it('keeps flat and solid commands apart', () => {
    expect(plan('view: 3d\nA = (0, 0, 0)\nCircle(A, 1)').problems[0].message).toMatch(/flat figures/);
    expect(plan('Sphere((0,0,0), 1)').problems[0].message).toMatch(/needs a 3D figure/);
    expect(plan('A = (1, 2, 3)').problems.length).toBe(1);
    expect(plan('view: 3d\nA = (1, 2)').problems[0].message).toMatch(/takes 3 arguments/);
  });
});


describe('figure list rows', () => {
  const body = 'view: -6..6, -4..4\nA = (1, 2)\n\nf(x) = x^2';
  it('lists the commands, not the view or blanks', () => expect(rowsOf(body)).toEqual([{ n: 2, text: 'A = (1, 2)' }, { n: 4, text: 'f(x) = x^2' }]));
  it('replaces or removes a line', () => {
    expect(setRow(body, 2, 'A = (3, 3)').split('\n')[1]).toBe('A = (3, 3)');
    expect(setRow(body, 2, '  ').split('\n')).toEqual(['view: -6..6, -4..4', '', 'f(x) = x^2']);
  });
  it('hides and shows with the braces', () => {
    expect(toggleHidden('f(x) = x')).toBe('f(x) = x {hidden}');
    expect(toggleHidden('f(x) = x {color=red}')).toBe('f(x) = x {color=red, hidden}');
    expect(toggleHidden('f(x) = x {color=red, hidden}')).toBe('f(x) = x {color=red}');
    expect(toggleHidden('f(x) = x {hidden}')).toBe('f(x) = x');
  });
});

describe('lock', () => {
  it('reads the flag and writes it on the view line', () => {
    expect(parseFigure('view: locked').view.locked).toBe(true);
    expect(parseFigure('view: -3..3, -2..2').view.locked).toBe(false);
    expect(withLocked('view: -3..3, -2..2\nA = (1, 1)', true)).toBe('view: -3..3, -2..2, locked\nA = (1, 1)');
    expect(withLocked('view: -3..3, -2..2, locked\nA = (1, 1)', false)).toBe('view: -3..3, -2..2\nA = (1, 1)');
    expect(withLocked('A = (1, 1)', true)).toBe('view: locked\nA = (1, 1)');
    expect(withLocked('view: locked\nA = (1, 1)', false)).toBe('A = (1, 1)');
  });
});

describe('list groups', () => {
  const body = 'A = (1, 1)\n# Shapes\nc = Circle(A, 2)\ns = Segment(A, B)\n# More\nB = (2, 2)';
  it('knows a heading', () => { expect(isHeader('# Shapes')).toBe(true); expect(isHeader('A = (1, 1)')).toBe(false); });
  it('moves a row to before another line', () => {
    expect(moveBlock(body, 1, 4)).toBe('# Shapes\nc = Circle(A, 2)\nA = (1, 1)\ns = Segment(A, B)\n# More\nB = (2, 2)');
    expect(moveBlock(body, 6, 3)).toBe('A = (1, 1)\n# Shapes\nB = (2, 2)\nc = Circle(A, 2)\ns = Segment(A, B)\n# More');
  });
  it('moves a row to the end, and leaves a move to its own place alone', () => {
    expect(moveBlock('a\nb\nc\n', 1, 5)).toBe('b\nc\na\n');
    expect(moveBlock(body, 3, 3)).toBe(body);
    expect(moveBlock(body, 3, 4)).toBe(body);
  });
  it('moves a heading with the lines under it', () => {
    expect(moveBlock(body, 2, 7)).toBe('A = (1, 1)\n# More\nB = (2, 2)\n# Shapes\nc = Circle(A, 2)\ns = Segment(A, B)');
    expect(moveBlock(body, 5, 2)).toBe('A = (1, 1)\n# More\nB = (2, 2)\n# Shapes\nc = Circle(A, 2)\ns = Segment(A, B)');
  });
});

describe('figure info', () => {
  it('works out area and perimeter', () => expect(polygonStats([[0, 0], [4, 0], [4, 3], [0, 3]])).toEqual({ area: 12, perimeter: 14 }));
  it('works out an ellipse from its foci and a point', () => {
    const s = ellipseStats([-3, 0], [3, 0], [0, 4])!;
    expect(s).toMatchObject({ center: [0, 0], a: 5, b: 4 });
    expect(s.e).toBeCloseTo(0.6);
    expect(ellipseStats([-3, 0], [3, 0], [0, 0])).toBeNull();
  });
});

describe('formulas as math', () => {
  it('shows a formula as LaTeX', () => {
    expect(toTex('x^2/4 - 2')).toBe('\\frac{x^{2}}{4} - 2');
    expect(toTex('sin(pi x)')).toBe('\\sin\\left(\\pi x\\right)');
    expect(toTex('sqrt(x+1)')).toBe('\\sqrt{x + 1}');
    expect(toTex('2*x')).toBe('2\\cdot x');
    expect(toTex('2x')).toBe('2 x');
    expect(toTex('oops(')).toBeNull();
    expect(toTex('\\frac{1}{x}')).toBe('\\frac{1}{x}');
  });
  it('shows an equation row, without its settings', () => {
    expect(rowTex('f(x) = x^2/4 {color=red}')).toBe('f(x) = \\frac{x^{2}}{4}');
    expect(rowTex('y = 2x + 1')).toBe('y = 2 x + 1');
    expect(rowTex('A = (1, 2)')).toBeNull();
    expect(rowTex('f(x) = e^{x}')).toBe('f(x) = e^{x}');
    expect(rowTex('f(x) = e^{x} {color=red}')).toBe('f(x) = e^{x}');
  });
  it('reads LaTeX as a formula', () => {
    expect(fromLatex('\\frac{x^{2}}{4}')).toBe('((x^(2))/(4))');
    expect(fromLatex('\\sqrt{x+1}')).toBe('sqrt(x+1)');
    expect(fromLatex('\\sqrt[3]{x}')).toBe('((x)^(1/(3)))');
    expect(fromLatex('2\\sin\\left(\\pi x\\right)')).toBe('2sin(pi x)');
    expect(fromLatex('a\\cdot b')).toBe('a*b');
  });
  it('draws a LaTeX formula', () => {
    expect(planFigure(parseFigure('f(x) = \\frac{x^{2}}{4}')).ops[0].args[0]).toEqual({ expr: '((x^(2))/(4))' });
  });
});

describe('points written where they are used', () => {
  const plan = (body: string) => planFigure(parseFigure(body));
  it('makes an unseen point for (x, y) and takes Circle(x, y, r)', () => {
    const { ops, problems } = plan('c = Circle((1, 2), 3)\nd = Circle(0, 0, 1)\ns = Segment((0, 0), (1, 1))');
    expect(problems).toEqual([]);
    const hidden = ops.filter((o) => o.kind === 'point');
    expect(hidden).toHaveLength(4);
    expect(hidden.every((o) => o.look.hidden && !o.named)).toBe(true);
    expect(ops.find((o) => o.name === 'd')!.args).toHaveLength(2);
  });
  it('says how to write a point, and what a command takes', () => {
    expect(plan('c = Circle(Q, 1)').problems[0].message).toMatch(/\(x, y\)/);
    expect(plan('c = Circle(A)').problems[0].message).toMatch(/Circle takes 2 arguments/);
  });
});

describe('row layouts', () => {
  it('groups a command\'s fields by what they mean', () => {
    expect(layoutOf('Circle', 3)).toEqual([['Position', 'x', 'y'], ['Radius', 'r']]);
    expect(layoutOf('circle', 2)?.[0][0]).toBe('Center');
    expect(layoutOf('', 2)).toEqual([['Position', 'x', 'y']]);
    expect(layoutOf('Polygon', 4)).toHaveLength(1);
    expect(layoutOf('Circle', 5)).toBeNull();
    expect(layoutOf('Fill', 3)).toBeNull();
  });
  it('says how a command is written', () => {
    expect(helpFor('Circle')).toMatch(/Position \(x, y\) · Radius \(r\)\nor Center/);
  });
  it('takes coordinates in place of points', () => {
    const { ops, problems } = planFigure(parseFigure('s = Segment(0, 0, 1, 1)\np = Polygon(0, 0, 4, 0, 0, 3)'));
    expect(problems).toEqual([]);
    expect(ops.filter((o) => o.kind === 'point')).toHaveLength(5);
  });
});

describe('row fields and completion', () => {
  it('splits a row into its arguments and keeps the rest', () => {
    expect(fieldsOf('A = (1, -2.5)', 'point')).toEqual({ pre: 'A = ', args: ['1', '-2.5'], post: '' });
    expect(fieldsOf('c = Circle(A, 2) {color=red}', 'circle')).toEqual({ pre: 'c = Circle', args: ['A', '2'], post: ' {color=red}' });
    expect(fieldsOf('B = (f(1, 2), 3)', 'point')?.args).toEqual(['f(1, 2)', '3']);
  });
  it('leaves other rows alone', () => {
    expect(fieldsOf('f(x) = sin(x)', 'functiongraph')).toBeNull();
    expect(fieldsOf('Circle(A, )', 'circle')?.args).toEqual(['A', '']);
    expect(fieldsOf('q = Circle(, )')?.pre).toBe('q = Circle');
    expect(fieldsOf('q = Slider(, )')).toBeNull();
    expect(template('Circle')).toBe('Circle(, , )');
    expect(template('Segment')).toBe('Segment(, )');
    expect(template('Slider')).toBeNull();
    expect(fieldsOf('A = Point(1)', 'point')).toBeNull();
    expect(fieldsOf('A = (1, 2) + 3', 'point')).toBeNull();
  });
  it('writes the line back with new values', () => {
    const f = fieldsOf('c = Circle(A, 2) {dashed}', 'circle')!;
    expect(fromFields(f, ['A', '3'])).toBe('c = Circle(A, 3) {dashed}');
  });
  it('suggests commands after = or at a line start', () => {
    expect(suggest('c = Cir', 7)?.items.map((i) => i.name)).toEqual(['Circle']);
    expect(suggest('c = Cir', 7)?.from).toBe(4);
    expect(suggest('Seg', 3)?.items[0].name).toBe('Segment');
    expect(suggest('A', 1)).toBeNull(); // (a point's name)
    expect(suggest('f(x) = s', 8)).toBeNull();
  });
});

describe('formulas typed with braces, and points from sliders', () => {
  it('reads 2x/3^{5} and shows it as math', () => {
    expect(normalize('2x/3^{5}')).toBe('2*x/3^(5)');
    expect(rowTex('g(x) = 2x/3^{5}')).toMatch(/3\^/);
    expect(planFigure(parseFigure('g(x) = 2x/3^{5}')).problems).toEqual([]);
  });
  it('takes a center made of slider names', () => {
    expect(planFigure(parseFigure('a = Slider(0, 3, 1)\nb = Slider(0, 3, 1)\nc = Circle(a, b, 1)')).problems).toEqual([]);
  });
});

describe('the add box lists what can be added', () => {
  it('offers the next free names and templates', async () => {
    const { addables, findAddables } = await import('./figuretools');
    const all = addables('A = (1, 2)\nf(x) = x');
    expect(all.find((a) => a.label === 'Point')?.line).toBe('B = (0, 0)');
    expect(all.find((a) => a.label === 'Function')?.line).toBe('g(x) = x^2');
    expect(all.find((a) => a.label === 'Circle')?.line).toMatch(/^Circle\(/);
    expect(findAddables(all, '').length).toBe(all.length);
    expect(findAddables(all, 'cir')[0].label).toBe('Circle');
    expect(findAddables(all, 'zzzz')).toEqual([]);
  });
});

describe('color and heatmap edits', () => {
  it('sets, replaces and clears a line\'s color', () => {
    expect(withColor('f(x) = x', '#e5484d')).toBe('f(x) = x {color=#e5484d}');
    expect(withColor('f(x) = x {color=red, dashed}', 'blue')).toBe('f(x) = x {color=blue, dashed}');
    expect(withColor('f(x) = x {color=red}', null)).toBe('f(x) = x');
    expect(withColor('f(x) = x {hidden}', null)).toBe('f(x) = x {hidden}');
  });
  it('turns the heatmap flag on and off on the view line', () => {
    expect(withFlag('z = x*y', 'heatmap', true)).toBe('view: heatmap\nz = x*y');
    expect(withFlag('view: 3d, -3..3\nz = x', 'heatmap', true)).toBe('view: 3d, -3..3, heatmap\nz = x');
    expect(withFlag('view: 3d, heatmap\nz = x', 'heatmap', false)).toBe('view: 3d\nz = x');
    expect(parseFigure('view: 3d, heatmap\nz = x*y').view.heatmap).toBe(true);
  });
});

describe('the draw queue', () => {
  it('draws one at a time, and not while the note is being scrolled', async () => {
    const { vi } = await import('vitest');
    vi.useFakeTimers();
    try {
      const { drawWhenQuiet, scrolling } = await import('./figurequeue');
      const ran: string[] = [];
      vi.advanceTimersByTime(1000); // (long since any scrolling)
      scrolling();
      drawWhenQuiet(() => { ran.push('a'); scrolling(); }); // (a scroll begins while it draws)
      drawWhenQuiet(() => ran.push('b'));
      vi.advanceTimersByTime(100);
      scrolling(); // still scrolling
      vi.advanceTimersByTime(100);
      expect(ran).toEqual([]);
      vi.advanceTimersByTime(60);
      expect(ran).toEqual(['a']); // one per turn
      vi.advanceTimersByTime(100);
      expect(ran).toEqual(['a']); // b waits for that scroll to end
      vi.advanceTimersByTime(60);
      expect(ran).toEqual(['a', 'b']);
      drawWhenQuiet(() => ran.push('c')); // nothing scrolling: no wait beyond a turn
      vi.advanceTimersByTime(1);
      expect(ran).toEqual(['a', 'b', 'c']);
    } finally { vi.useRealTimers(); }
  });
});
