import { describe, expect, it } from 'vitest';
import { pageAlt, pagesMarkdown, parseRange } from './pdfimport';

describe('page lists', () => {
  it('empty means every page', () => { expect(parseRange('', 3)).toEqual([1, 2, 3]); expect(parseRange('  ', 2)).toEqual([1, 2]); });
  it('reads numbers and ranges', () => {
    expect(parseRange('2', 5)).toEqual([2]);
    expect(parseRange('1-3, 5', 9)).toEqual([1, 2, 3, 5]);
    expect(parseRange('3-', 5)).toEqual([3, 4, 5]);
    expect(parseRange('-2', 5)).toEqual([1, 2]);
    expect(parseRange('5 1 3', 9)).toEqual([1, 3, 5]);
    expect(parseRange('2-4, 3-5', 9)).toEqual([2, 3, 4, 5]);
  });
  it('stops at the last page', () => { expect(parseRange('4-99', 6)).toEqual([4, 5, 6]); });
  it('refuses what is not a list or is out of range', () => {
    for (const bad of ['abc', '0', '7', '3-1', '-', '1,x', '1..3']) expect(parseRange(bad, 6)).toBeNull();
  });
});

describe('what a page says', () => {
  it('puts the words after the page number', () => { expect(pageAlt(2, 'Cell  division\n and growth')).toBe('Page 2: Cell division and growth'); });
  it('is just the number when there is no text', () => { expect(pageAlt(4, '   ')).toBe('Page 4'); });
  it('keeps out what would break the picture link', () => { expect(pageAlt(1, 'a [b] <c> `d` \\e')).toBe('Page 1: a b c d e'); });
  it('cuts long text at a word', () => {
    const alt = pageAlt(1, 'word '.repeat(100));
    expect(alt.length).toBeLessThan(180);
    expect(alt.endsWith('word…')).toBe(true);
  });
});

describe('the note text', () => {
  it('has a picture then room to write, per page', () => {
    expect(pagesMarkdown([{ alt: 'Page 1', src: 'images/a.jpg' }, { alt: 'Page 2', src: 'images/b.jpg' }])).toBe('![Page 1](images/a.jpg)\n\n![Page 2](images/b.jpg)\n\n');
  });
});
