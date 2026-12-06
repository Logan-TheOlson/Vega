import { describe, expect, it } from 'vitest';
import { cells, drawable, inlineParts, parseTable } from './tablemd';

describe('tables', () => {
  it('splits rows into cells', () => {
    expect(cells('| a | b |')).toEqual(['a', 'b']);
    expect(cells('a | b')).toEqual(['a', 'b']);
    expect(cells('| a \\| b | c |')).toEqual(['a | b', 'c']);
    expect(cells('| | x |')).toEqual(['', 'x']);
  });
  it('reads a table with alignment and pads short rows', () => {
    const t = parseTable(['| Q | S | U |', '| :-- | :-: | --: |', '| Force | F |', '| Energy | E | joule |'])!;
    expect(t.head).toEqual(['Q', 'S', 'U']);
    expect(t.align).toEqual(['left', 'center', 'right']);
    expect(t.rows).toEqual([['Force', 'F', ''], ['Energy', 'E', 'joule']]);
  });
  it('is not a table without a delimiter row of the same width', () => {
    expect(parseTable(['| a | b |', '| x | y |'])).toBeNull();
    expect(parseTable(['| a | b |', '| --- |'])).toBeNull();
    expect(parseTable(['| a |'])).toBeNull();
  });
  it('draws maths but leaves tables with tags as source', () => {
    expect(drawable(parseTable(['| a |', '| - |', '| plain |'])!)).toBe(true);
    expect(drawable(parseTable(['| a |', '| - |', '| $x$ |'])!)).toBe(true);
    expect(drawable(parseTable(['| a |', '| - |', '| <u>x</u> |'])!)).toBe(false);
  });
  it('finds maths, and not prices', () => {
    expect(inlineParts('mass $m$ and $\\frac{a}{b}$')).toEqual([{ text: 'mass ' }, { text: 'm', style: 'math' }, { text: ' and ' }, { text: '\\frac{a}{b}', style: 'math' }]);
    expect(inlineParts('costs $5 and $6')).toEqual([{ text: 'costs $5 and $6' }]);
    expect(inlineParts('$a*b*c$')).toEqual([{ text: 'a*b*c', style: 'math' }]);
  });
  it('splits styled text', () => {
    expect(inlineParts('a **b** `c` ~~d~~ *e*')).toEqual([{ text: 'a ' }, { text: 'b', style: 'b' }, { text: ' ' }, { text: 'c', style: 'code' }, { text: ' ' }, { text: 'd', style: 's' }, { text: ' ' }, { text: 'e', style: 'i' }]);
    expect(inlineParts('plain')).toEqual([{ text: 'plain' }]);
  });
});
