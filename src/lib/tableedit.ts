/**
 * Editing a table without ever seeing its markdown: the changes a row or column menu makes, writing a table back as
 * markdown, and turning what a cell holds (bold, italic, strikethrough, code, math) back into the cell's markdown.
 * Plain data in and out, so it is tested without a screen.
 */
import type { Align, Sizes, Table } from './tablemd';

const rule = (a: Align) => (a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---');
const line = (cells: string[]) => `| ${cells.map((c) => c || ' ').join(' | ')} |`;

// ---------- dragged sizes: kept in a comment line above the table ----------

const SIZES = /^\s*<!--table:([^|>]*)\|([^>]*)-->\s*$/;
const nums = (s: string) => s.split(',').map((x) => { const n = Number(x); return x.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : null; });

/** The sizes a comment line holds (`<!--table:120,,200|40,,60-->`: column widths, then row heights), or null if it is not one. */
export function parseSizes(line: string): Sizes | null {
  const m = SIZES.exec(line);
  return m ? { cols: nums(m[1]), rows: nums(m[2]) } : null;
}

const sizesLine = (s: Sizes) => `<!--table:${s.cols.map((n) => n ?? '').join(',')}|${s.rows.map((n) => n ?? '').join(',')}-->`;
const hasSizes = (s?: Sizes) => !!s && [...s.cols, ...s.rows].some((n) => n);

/** The table as markdown (with its sizes line first, if it has dragged sizes). */
export const serialize = (t: Table) => [...(hasSizes(t.sizes) ? [sizesLine(t.sizes!)] : []), line(t.head), line(t.align.map(rule)), ...t.rows.map(line)].join('\n');

const MIN = 40;
const fit = (a: (number | null)[], n: number) => Array.from({ length: n }, (_, i) => a[i] ?? null);

/** Sets one column's width (null: automatic again). */
export function resizeCol(t: Table, col: number, w: number | null): Table {
  const cols = fit(t.sizes?.cols ?? [], t.head.length);
  cols[col] = w === null ? null : Math.max(MIN, Math.round(w));
  return { ...t, sizes: { cols, rows: fit(t.sizes?.rows ?? [], t.rows.length + 1) } };
}

/** Sets one row's height, row 0 being the header (null: automatic again). */
export function resizeRow(t: Table, row: number, h: number | null): Table {
  const rows = fit(t.sizes?.rows ?? [], t.rows.length + 1);
  rows[row] = h === null ? null : Math.max(24, Math.round(h));
  return { ...t, sizes: { cols: fit(t.sizes?.cols ?? [], t.head.length), rows } };
}

const width = (t: Table) => t.head.length;

export function addRow(t: Table, at: number): Table {
  const rows = [...t.rows];
  const k = Math.max(0, Math.min(rows.length, at));
  rows.splice(k, 0, t.head.map(() => ''));
  return { ...t, rows, sizes: t.sizes && { ...t.sizes, rows: [...fit(t.sizes.rows, t.rows.length + 1).slice(0, k + 1), null, ...fit(t.sizes.rows, t.rows.length + 1).slice(k + 1)] } };
}

/** Row 0 is the header, which cannot be removed (a table needs one). */
export function removeRow(t: Table, row: number): Table {
  if (row <= 0 || row > t.rows.length) return t;
  return { ...t, rows: t.rows.filter((_, i) => i !== row - 1), sizes: t.sizes && { ...t.sizes, rows: fit(t.sizes.rows, t.rows.length + 1).filter((_, i) => i !== row) } };
}

export function addCol(t: Table, at: number): Table {
  const k = Math.max(0, Math.min(width(t), at));
  const put = <T,>(a: T[], v: T) => [...a.slice(0, k), v, ...a.slice(k)];
  return { head: put(t.head, `Column ${k + 1}`), align: put<Align>(t.align, null), rows: t.rows.map((r) => put(r, '')), sizes: t.sizes && { ...t.sizes, cols: put<number | null>(fit(t.sizes.cols, t.head.length), null) } };
}

export function removeCol(t: Table, col: number): Table {
  if (width(t) <= 1 || col < 0 || col >= width(t)) return t;
  const cut = <T,>(a: T[]) => a.filter((_, i) => i !== col);
  return { head: cut(t.head), align: cut(t.align), rows: t.rows.map(cut), sizes: t.sizes && { ...t.sizes, cols: cut(fit(t.sizes.cols, t.head.length)) } };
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
