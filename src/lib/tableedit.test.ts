import { describe, expect, it } from 'vitest';
import { parseSizes, resizeCol, resizeRow, addCol, addRow, cellMarkdown, removeCol, removeRow, serialize, setAlign, setCell } from './tableedit';
import { parseTable } from './tablemd';

const t = () => parseTable(['| a | b |', '|---|:-:|', '| 1 | 2 |', '| 3 | 4 |'])!;

describe('table edits', () => {
  it('writes a table back as markdown that reads the same', () => { expect(parseTable(serialize(t()).split('\n'))).toEqual(t()); });
  it('adds a row at a place, empty', () => { expect(addRow(t(), 1).rows).toEqual([['1', '2'], ['', ''], ['3', '4']]); });
  it('removes a body row but never the header', () => { expect(removeRow(t(), 1).rows).toEqual([['3', '4']]); expect(removeRow(t(), 0)).toEqual(t()); });
  it('adds a column everywhere, and keeps one column at least', () => {
    const c = addCol(t(), 1);
    expect(c.head).toEqual(['a', 'Column 2', 'b']);
    expect(c.rows[0]).toEqual(['1', '', '2']);
    expect(c.align).toEqual([null, null, 'center']);
    expect(removeCol(removeCol(t(), 0), 0).head).toEqual(['b']);
  });
  it('aligns a column', () => { expect(setAlign(t(), 0, 'right').align).toEqual(['right', 'center']); });
  it('sets a cell, header or body', () => { expect(setCell(t(), 0, 1, 'B').head[1]).toBe('B'); expect(setCell(t(), 2, 0, 'x').rows[1][0]).toBe('x'); });
  it('writes empty cells as a space so the row keeps its shape', () => { expect(serialize(addRow(t(), 2)).split('\n')[4]).toBe('|   |   |'); });
});

describe('cellMarkdown', () => {
  it('turns bold, italic, strike, code and math back into markdown', () => {
    expect(cellMarkdown([{ text: 'a ' }, { tag: 'b', kids: [{ text: 'b' }] }, { text: ' ' }, { tag: 'i', kids: [{ text: 'c' }] }, { math: 'x^2' }, { tag: 'code', kids: [{ text: 'd' }] }, { tag: 's', kids: [{ text: 'e' }] }]))
      .toBe('a **b** *c*$x^2$`d`~~e~~');
  });
  it('keeps spaces outside the marks, escapes pipes, and drops empty formatting', () => {
    expect(cellMarkdown([{ tag: 'b', kids: [{ text: ' hi ' }] }, { text: 'a|b' }, { tag: 'i', kids: [{ text: ' ' }] }])).toBe('**hi** a\\|b');
  });
  it('treats line breaks as spaces', () => { expect(cellMarkdown([{ text: 'a' }, { br: true }, { text: 'b' }])).toBe('a b'); });
});

describe('dragged sizes', () => {
  it('writes a sizes line above the table and reads it back', () => {
    const sized = resizeRow(resizeCol(t(), 1, 200), 2, 60);
    const md = serialize(sized);
    expect(md.split('\n')[0]).toBe('<!--table:|200|,,60-->'.replace('|200|', ',200|'));
    expect(parseSizes(md.split('\n')[0])).toEqual({ cols: [null, 200], rows: [null, null, 60] });
  });
  it('writes no line for a table with no dragged sizes, or when they are all reset', () => {
    expect(serialize(t()).startsWith('|')).toBe(true);
    expect(serialize(resizeCol(resizeCol(t(), 0, 90), 0, null)).startsWith('|')).toBe(true);
  });
  it('keeps a minimum size', () => { expect(resizeCol(t(), 0, 3).sizes!.cols[0]).toBe(40); });
  it('keeps sizes with their columns and rows when some are added or removed', () => {
    const s = resizeRow(resizeCol(t(), 1, 200), 2, 60);
    expect(addCol(s, 0).sizes!.cols).toEqual([null, null, 200]);
    expect(removeCol(s, 0).sizes!.cols).toEqual([200]);
    expect(addRow(s, 0).sizes!.rows).toEqual([null, null, null, 60]);
    expect(removeRow(s, 1).sizes!.rows).toEqual([null, 60]);
  });
  it('ignores lines that are not a sizes line', () => { expect(parseSizes('<!--center-->')).toBe(null); });
});
