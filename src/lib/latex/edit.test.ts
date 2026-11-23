import { describe, expect, it } from 'vitest';
import { autoFraction, enclosingEnvironment, enlargeBrackets, inNoFractionGroup, inTable, tabBack, tabOut, tabOutByBrackets } from './edit';

describe('autoFraction', () => {
  const num = (s: string) => autoFraction(s)?.numerator ?? null;
  it('takes a simple run as the numerator', () => {
    expect(num('1')).toBe('1');
    expect(num('x')).toBe('x');
    expect(num('12.5')).toBe('12.5');
    expect(num('abc')).toBe('abc');
  });
  it('stops at an operator or space', () => {
    expect(num('a + b')).toBe('b');
    expect(num('1+2')).toBe('2');
    expect(num('x = 3')).toBe('3');
    expect(num('a, b')).toBe('b');
    expect(num('a,b')).toBe('a,b'); // a comma does not end it
    expect(num('\\alpha b')).toBe('\\alpha b'); // nor does a space after a Greek letter
    expect(num('1 + \\beta c')).toBe('\\beta c');
    expect(num('a - b')).toBe('b');
  });
  it('keeps powers and subscripts with their base', () => {
    expect(num('x^2')).toBe('x^2');
    expect(num('x^{2}')).toBe('x^{2}');
    expect(num('a_{ij}')).toBe('a_{ij}');
    expect(num('1 + x_1^2')).toBe('x_1^2');
  });
  it('keeps a whole command with its arguments', () => {
    expect(num('\\alpha')).toBe('\\alpha');
    expect(num('\\vec{v}')).toBe('\\vec{v}');
    expect(num('a + \\sqrt{x+1}')).toBe('\\sqrt{x+1}');
    expect(num('\\frac{a}{b}')).toBe('\\frac{a}{b}');
  });
  it('takes a bracketed group and drops the outer brackets', () => {
    expect(num('(a+b)')).toBe('a+b');
    expect(num('x + (a+b)')).toBe('a+b');
    expect(num('((a+b)c)')).toBe('(a+b)c');
    expect(num('(x)')).toBe('x');
  });
  it('keeps the brackets when the group belongs to something before it', () => {
    expect(num('\\sin(x)')).toBe('\\sin(x)');
    expect(num('f(x)')).toBe('f(x)');
    expect(num('(a)(b)')).toBe('(a)(b)'); // two groups, not one
  });
  it('drops \\left( … \\right) too', () => {
    expect(num('\\left(a+b\\right)')).toBe('a+b');
  });
  it('does not reach out of an opening bracket that is still open', () => {
    expect(num('(a+b')).toBe('b'); // inside an unclosed bracket, the usual rules apply
    expect(num('\\frac{a}{')).toBeNull();
  });
  it('has nothing to take after a space or at the start', () => {
    expect(autoFraction('')).toBeNull();
    expect(autoFraction('a + ')).toBeNull();
    expect(autoFraction('a ')).toBeNull();
  });
  it('reports where the numerator starts', () => {
    expect(autoFraction('a + bc')?.start).toBe(4);
    expect(autoFraction('x + (a+b)')?.start).toBe(4);
  });
});

describe('inNoFractionGroup', () => {
  it('is true inside an exponent or a unit', () => {
    expect(inNoFractionGroup('x^{2')).toBe(true);
    expect(inNoFractionGroup('\\pu{1')).toBe(true);
    expect(inNoFractionGroup('x^{2} + 1')).toBe(false);
    expect(inNoFractionGroup('\\frac{1')).toBe(false);
  });
});

describe('enlargeBrackets', () => {
  /** Applies the edits, so the tests read as before and after. */
  const grow = (math: string) => {
    let out = math;
    for (const e of enlargeBrackets(math).sort((x, y) => y.from - x.from)) out = out.slice(0, e.from) + e.insert + out.slice(e.to);
    return out;
  };
  it('grows a pair with tall contents, adding the spaces Latex Suite adds', () => {
    expect(grow('(\\frac{a}{b})')).toBe('\\left( \\frac{a}{b} \\right)');
    expect(grow('x + [\\sum_{i} a_i]')).toBe('x + \\left[ \\sum_{i} a_i \\right]');
    expect(grow('(\\int_0^1 f)')).toBe('\\left( \\int_0^1 f \\right)');
    expect(grow('\\{\\prod_i x_i\\}')).toBe('\\left\\{ \\prod_i x_i \\right\\}');
    expect(grow('\\langle \\frac{a}{b} \\rangle')).toBe('\\left\\langle  \\frac{a}{b}  \\right\\rangle');
  });
  it('leaves ordinary pairs alone', () => {
    expect(grow('(a+b)')).toBe('(a+b)');
    expect(grow('(x^2)')).toBe('(x^2)');
    expect(grow('(\\sqrt{x})')).toBe('(\\sqrt{x})');
  });
  it('checks every pair in the equation, nested ones included', () => {
    expect(grow('(a)(\\frac{1}{2})')).toBe('(a)\\left( \\frac{1}{2} \\right)');
    expect(grow('(\\frac{1}{2} + (b))')).toBe('\\left( \\frac{1}{2} + (b) \\right)');
    expect(grow('(\\frac{1}{(x)})')).toBe('\\left( \\frac{1}{\\left( x \\right)} \\right)'.replace('\\left( x \\right)', '(x)'));
  });
  it('waits for the pair to be complete', () => {
    expect(grow('(\\frac{a}{b}')).toBe('(\\frac{a}{b}');
    expect(grow('(\\frac{a}{')).toBe('(\\frac{a}{');
  });
  it('does not touch pairs that are sized already', () => {
    expect(grow('\\left(\\frac{a}{b}\\right)')).toBe('\\left(\\frac{a}{b}\\right)');
    expect(grow('\\bigl(\\frac{a}{b}\\bigr)')).toBe('\\bigl(\\frac{a}{b}\\bigr)');
  });
  it('does not pair brackets across a brace group', () => {
    expect(grow('(\\frac{a)}{b}')).toBe('(\\frac{a)}{b}');
  });
});

describe('tabOut', () => {
  it('moves just past the next closing bracket', () => {
    expect(tabOut('}')).toBe(1);
    expect(tabOut(' x) + 2')).toBe(3);
    expect(tabOut('a]b')).toBe(2);
  });
  it('picks the first closing bracket of any kind', () => {
    expect(tabOut('x] y)')).toBe(2);
    expect(tabOut(' x \\rangle')).toBe(10);
    expect(tabOut('x \\rvert y')).toBe(8);
    expect(tabOut('x \\} y')).toBe(4);
  });
  it('counts the delimiter after \\right, whatever it is', () => {
    expect(tabOut(' x \\right| + 1')).toBe(10);
  });
  it('does not take an opening one after \\left for a closing one', () => {
    expect(tabOut('\\left) x )')).toBe(10);
  });
  it('returns null when there is none', () => {
    expect(tabOut('')).toBeNull();
    expect(tabOut(' + 2')).toBeNull();
  });
});

describe('tabOutByBrackets', () => {
  it('finds a closing bracket that has no opener in the same text', () => {
    expect(tabOutByBrackets('2) + 3')).toBe(2);
    expect(tabOutByBrackets('(a) + b) c')).toBe(8);
  });
  it('is null when everything is balanced', () => {
    expect(tabOutByBrackets('(a) + b')).toBeNull();
    expect(tabOutByBrackets('')).toBeNull();
  });
});

describe('tabBack', () => {
  it('goes to the previous opening bracket, or to its \\left', () => {
    expect(tabBack('x + (a')).toBe(4);
    expect(tabBack('\\frac{a')).toBe(5);
    expect(tabBack('x \\left( a')).toBe(2);
    expect(tabBack('x + 1')).toBeNull();
  });
});

describe('enclosingEnvironment', () => {
  const m = '\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix} + x';
  it('finds the environment the cursor is in', () => {
    expect(enclosingEnvironment(m, 20)).toEqual({ name: 'pmatrix', from: 0, to: m.indexOf(' + x') });
  });
  it('is null outside, and handles one that is not closed yet', () => {
    expect(enclosingEnvironment(m, m.length)).toBeNull();
    expect(enclosingEnvironment('\\begin{align} a', 15)).toEqual({ name: 'align', from: 0, to: null });
  });
  it('picks the innermost', () => {
    const n = '\\begin{cases} \\begin{pmatrix} 1 \\end{pmatrix} \\end{cases}';
    expect(enclosingEnvironment(n, 32)?.name).toBe('pmatrix');
    expect(enclosingEnvironment(n, 14)?.name).toBe('cases');
  });
});

describe('inTable', () => {
  it('is true inside matrices and alignments', () => {
    expect(inTable(['pmatrix'])).toBe(true);
    expect(inTable(['align'])).toBe(true);
    expect(inTable(['aligned', 'cases'])).toBe(true);
  });
  it('is about the innermost environment', () => {
    expect(inTable(['cases', 'foo'])).toBe(false);
    expect(inTable([])).toBe(false);
  });
});
