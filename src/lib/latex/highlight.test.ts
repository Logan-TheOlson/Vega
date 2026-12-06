import { describe, expect, it } from 'vitest';
import { highlightLatex, type Token } from './highlight';

const kinds = (src: string) => highlightLatex(src).map((t) => `${src.slice(t.from, t.to)}:${t.kind}`);

describe('highlightLatex', () => {
  it('tells commands, numbers and operators apart', () => {
    expect(kinds('\\frac{1}{2}+x^2')).toEqual(['\\frac:cmd', '{:b0', '1:num', '}:b0', '{:b0', '2:num', '}:b0', '+:op', '^:op', '2:num']);
  });
  it('colors brackets by how deep they are, and flags ones that do not match', () => {
    expect(kinds('(a[b{c}])')).toEqual(['(:b0', '[:b1', '{:b2', '}:b2', ']:b1', '):b0']);
    expect(kinds('a)')).toEqual(['):err']);
    expect(kinds('{a]')).toEqual(['{:b0', ']:err']);
    expect(kinds('((((x))))').map((k) => k.split(':')[1])).toEqual(['b0', 'b1', 'b2', 'b3', 'b3', 'b2', 'b1', 'b0']);
  });
  it('treats \\begin and \\end with their names as environments', () => {
    expect(kinds('\\begin{align*}a\\\\b\\end{align*}')).toEqual(['\\begin:env', '{align*}:env', '\\\\:op', '\\end:env', '{align*}:env']);
  });
  it('colors a comment to the end of the line only', () => {
    expect(kinds('a % note 1+2\nb')).toEqual(['% note 1+2:comment']);
  });
  it('handles escaped symbols and decimals', () => {
    expect(kinds('\\{ 3.14 \\%')).toEqual(['\\{:cmd', '3.14:num', '\\%:cmd']);
  });
  it('never overlaps and stays in order', () => {
    const src = '\\begin{pmatrix} 1 & 2 \\\\ 3 & (4) \\end{pmatrix} % x';
    const t: Token[] = highlightLatex(src);
    for (let i = 1; i < t.length; i++) expect(t[i].from).toBeGreaterThanOrEqual(t[i - 1].to);
  });
  it('is empty for plain text', () => {
    expect(highlightLatex('abc')).toEqual([]);
  });
});
