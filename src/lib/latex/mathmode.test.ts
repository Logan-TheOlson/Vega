import { describe, expect, it } from 'vitest';
import { findMath, mathContextAt, openEnvironments } from './mathmode';

const inner = (doc: string) => findMath(doc).map((r) => doc.slice(r.innerFrom, r.innerTo));
const shape = (doc: string) => findMath(doc).map((r) => `${r.display ? 'D' : 'I'}:${doc.slice(r.innerFrom, r.innerTo)}`);

describe('findMath: inline', () => {
  it('finds inline math', () => {
    expect(shape('Energy $E = mc^2$ is famous')).toEqual(['I:E = mc^2']);
    expect(shape('$a$ and $b$')).toEqual(['I:a', 'I:b']);
  });
  it('gives the range of the delimiters too', () => {
    const [r] = findMath('x $y$ z');
    expect([r.from, r.to, r.innerFrom, r.innerTo]).toEqual([2, 5, 3, 4]);
  });
  it('does not treat money as math', () => {
    expect(inner('It costs $5 and $6 today')).toEqual([]);
    expect(inner('$5')).toEqual([]);
    expect(inner('pay $ 5 $ now')).toEqual([]); // spaces inside the delimiters
  });
  it('skips a closing $ that is followed by a digit', () => {
    expect(inner('$x$5')).toEqual([]); // that second $ looks like the start of a price, not a closer
    expect(inner('$x$ 5')).toEqual(['x']); // but a space after it is fine
  });
  it('allows a single-character formula', () => {
    expect(inner('let $n$ be')).toEqual(['n']);
  });
  it('an unmatched $ is just a dollar sign', () => {
    expect(inner('a $b without end')).toEqual([]);
  });
  it('inline math cannot run across a blank line', () => {
    expect(inner('$a\n\nb$')).toEqual([]);
    expect(inner('$a\nb$')).toEqual(['a\nb']); // a single line break is fine
  });
  it('escaped dollars are not delimiters', () => {
    expect(inner('cost \\$5 or \\$6')).toEqual([]);
    expect(inner('$a \\$ b$')).toEqual(['a \\$ b']);
    expect(inner('\\\\$x$')).toEqual(['x']); // an escaped backslash does not escape the dollar
  });
});

describe('findMath: display', () => {
  it('finds display math, even over several lines', () => {
    expect(shape('before\n$$\n\\int_0^1 x\\,dx\n$$\nafter')).toEqual(['D:\n\\int_0^1 x\\,dx\n']);
    expect(shape('$$a$$')).toEqual(['D:a']);
  });
  it('display math may contain blank lines', () => {
    expect(shape('$$a\n\nb$$')).toEqual(['D:a\n\nb']);
  });
  it('a lone $$ is an empty inline formula (what appears when "$" is auto-paired)', () => {
    expect(shape('$$')).toEqual(['I:']);
    const [r] = findMath('ab $$ cd');
    expect([r.innerFrom, r.innerTo]).toEqual([4, 4]);
  });
  it('finds both kinds in one note', () => {
    expect(shape('a $x$ b\n$$y$$\nc $z$')).toEqual(['I:x', 'D:y', 'I:z']);
  });
});

describe('findMath: code', () => {
  it('ignores math inside inline code', () => {
    expect(inner('use `$x$` in code and $y$')).toEqual(['y']);
    expect(inner('``a $ b`` and $c$')).toEqual(['c']);
  });
  it('ignores math inside fenced code blocks', () => {
    expect(inner('```\n$x$\n```\n$y$')).toEqual(['y']);
    expect(inner('~~~\n$$a$$\n~~~\nthen $b$')).toEqual(['b']);
  });
  it('an unclosed fence hides the rest of the note', () => {
    expect(inner('$a$\n```\n$b$')).toEqual(['a']);
  });
  it('a lone backtick is just a backtick', () => {
    expect(inner('it`s $x$')).toEqual(['x']);
  });
});

describe('mathContextAt', () => {
  const doc = 'before $x^2$ after $$\na\n$$';
  it('is inside the math between and at the inner edges', () => {
    expect(mathContextAt(doc, 8)?.display).toBe(false); // right after the opening $
    expect(mathContextAt(doc, 11)).not.toBeNull(); // right before the closing $
    expect(mathContextAt(doc, 7)).toBeNull(); // before the opening $
    expect(mathContextAt(doc, 12)).toBeNull(); // after the closing $
  });
  it('knows display from inline', () => {
    expect(mathContextAt(doc, doc.indexOf('\na') + 1)?.display).toBe(true);
  });
  it('is not in math in plain text', () => {
    expect(mathContextAt('no math here', 3)).toBeNull();
  });
  it('knows when it is inside \\text{…}', () => {
    const d = '$a \\text{if } b$';
    expect(mathContextAt(d, d.indexOf('if') + 1)?.inText).toBe(true);
    expect(mathContextAt(d, d.indexOf(' b'))?.inText).toBe(false); // after the closing brace
    expect(mathContextAt(d, 2)?.inText).toBe(false);
  });
  it('nested braces inside \\text are still text', () => {
    const d = '$\\text{a {b} c}$';
    expect(mathContextAt(d, d.indexOf(' c'))?.inText).toBe(true);
  });
  it('other groups are not text', () => {
    const d = '$\\frac{a}{b}$';
    expect(mathContextAt(d, 9)?.inText).toBe(false);
  });
});

describe('openEnvironments', () => {
  it('lists open environments, innermost last', () => {
    expect(openEnvironments('\\begin{pmatrix} 1 & 2')).toEqual(['pmatrix']);
    expect(openEnvironments('\\begin{align} a \\begin{cases} b')).toEqual(['align', 'cases']);
  });
  it('closed ones are not listed', () => {
    expect(openEnvironments('\\begin{pmatrix} 1 \\end{pmatrix} + ')).toEqual([]);
    expect(openEnvironments('\\begin{align} \\begin{cases} x \\end{cases} y')).toEqual(['align']);
  });
  it('nothing open in plain math', () => {
    expect(openEnvironments('a + b')).toEqual([]);
  });
});
