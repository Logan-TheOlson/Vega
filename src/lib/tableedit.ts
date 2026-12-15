/**
 * Editing a table without ever seeing its markdown: the changes a row or column menu makes, writing a table back as
 * markdown, and turning what a cell holds (bold, italic, strikethrough, code, math) back into the cell's markdown.
 * Plain data in and out, so it is tested without a screen.
 */
import type { Align, Table } from './tablemd';

const rule = (a: Align) => (a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---');
const line = (cells: string[]) => `| ${cells.map((c) => c || ' ').join(' | ')} |`;

/** The table as markdown. */
export const serialize = (t: Table) => [line(t.head), line(t.align.map(rule)), ...t.rows.map(line)].join('\n');

const width = (t: Table) => t.head.length;

export function addRow(t: Table, at: number): Table {
  const rows = [...t.rows];
  rows.splice(Math.max(0, Math.min(rows.length, at)), 0, t.head.map(() => ''));
  return { ...t, rows };
}

/** Row 0 is the header, which cannot be removed (a table needs one). */
export function removeRow(t: Table, row: number): Table {
  if (row <= 0 || row > t.rows.length) return t;
  return { ...t, rows: t.rows.filter((_, i) => i !== row - 1) };
}

export function addCol(t: Table, at: number): Table {
  const k = Math.max(0, Math.min(width(t), at));
  const put = <T,>(a: T[], v: T) => [...a.slice(0, k), v, ...a.slice(k)];
  return { head: put(t.head, `Column ${k + 1}`), align: put<Align>(t.align, null), rows: t.rows.map((r) => put(r, '')) };
}

export function removeCol(t: Table, col: number): Table {
  if (width(t) <= 1 || col < 0 || col >= width(t)) return t;
  const cut = <T,>(a: T[]) => a.filter((_, i) => i !== col);
  return { head: cut(t.head), align: cut(t.align), rows: t.rows.map(cut) };
}

export function setAlign(t: Table, col: number, a: Align): Table {
  return { ...t, align: t.align.map((x, i) => (i === col ? a : x)) };
}

export function setCell(t: Table, row: number, col: number, md: string): Table {
  if (row === 0) return { ...t, head: t.head.map((c, i) => (i === col ? md : c)) };
  return { ...t, rows: t.rows.map((r, j) => (j === row - 1 ? r.map((c, i) => (i === col ? md : c)) : r)) };
}

// ---------- a cell's content back to markdown ----------

/** What a cell holds, as a tree (the screen's elements are turned into this, so the walk can be tested). */
export type CellNode = { text: string } | { tag: 'b' | 'i' | 's' | 'code'; kids: CellNode[] } | { math: string } | { br: true };

export function cellMarkdown(nodes: CellNode[]): string {
  const walk = (ns: CellNode[]): string => ns.map((n) => {
    if ('text' in n) return n.text.replace(/ /g, ' ').replace(/\|/g, '\\|');
    if ('math' in n) return `$${n.math}$`;
    if ('br' in n) return ' ';
    const inner = walk(n.kids);
    if (!inner.trim()) return inner;
    const m = { b: '**', i: '*', s: '~~', code: '`' }[n.tag];
    // the marks hug the words: spaces at the edges stay outside
    const lead = inner.length - inner.trimStart().length, trail = inner.length - inner.trimEnd().length;
    return inner.slice(0, lead) + m + inner.trim() + m + inner.slice(inner.length - trail);
  }).join('');
  return walk(nodes).replace(/\s+/g, ' ').trim();
}
