import { describe, expect, it } from 'vitest';
import { addCol, addRow, cellMarkdown, removeCol, removeRow, serialize, setAlign, setCell } from './tableedit';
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
