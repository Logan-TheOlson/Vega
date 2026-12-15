/**
 * A Markdown (GFM) table, read from its lines so the note can show it as a real table. Cells hold a little inline text
 * (bold, italic, strikethrough, code, maths between dollar signs), which `inlineParts` splits for drawing.
 */
export type Align = 'left' | 'center' | 'right' | null;
/** Sizes a person dragged: one width per column and one height per row (header first), in pixels; null is automatic. */
export type Sizes = { cols: (number | null)[]; rows: (number | null)[] };
export type Table = { head: string[]; align: Align[]; rows: string[][]; sizes?: Sizes };

/** The cells of one row: split at pipes that are not escaped, without the empty ends a leading or trailing pipe makes. */
export function cells(line: string): string[] {
  const t = line.trim();
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; }
    else if (t[i] === '|') { out.push(cur.trim()); cur = ''; }
    else cur += t[i];
  }
  out.push(cur.trim());
  if (t.startsWith('|')) out.shift();
  if (t.endsWith('|') && !t.endsWith('\\|')) out.pop();
  return out;
}

/** Null unless these lines are a header, a delimiter row (`---`, `:--`, `:-:`, `--:`) and then any rows. */
export function parseTable(lines: string[]): Table | null {
  if (lines.length < 2) return null;
  const head = cells(lines[0]), rule = cells(lines[1]);
  if (!head.length || rule.length !== head.length || !rule.every((c) => /^:?-+:?$/.test(c))) return null;
  const align = rule.map((c): Align => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null));
  const rows = lines.slice(2).map((l) => { const r = cells(l); return head.map((_, i) => r[i] ?? ''); });
  return { head, align, rows };
}

/** Whether a table can be drawn from its text alone: cells with HTML tags (colors, underline) are left as source. */
export const drawable = (t: Table) => ![...t.head, ...t.rows.flat()].some((c) => c.includes('<'));

export type Part = { text: string; style?: 'b' | 'i' | 's' | 'code' | 'math' };
/** Maths is `$…$` with no space inside the dollar signs and no digit straight after, so "costs $5 and $6" stays text. */
const INLINE = /\$(?!\s)((?:[^$\n\\]|\\.)*?[^\s$\\])\$(?!\d)|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|`(.+?)`|\*(.+?)\*|_(.+?)_/g;
/** A cell's text split into plain and styled parts. */
export function inlineParts(text: string): Part[] {
  const out: Part[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index! > at) out.push({ text: text.slice(at, m.index) });
    const style = m[1] !== undefined ? 'math' : m[2] !== undefined || m[3] !== undefined ? 'b' : m[4] !== undefined ? 's' : m[5] !== undefined ? 'code' : 'i';
    out.push({ text: m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6] ?? m[7], style });
    at = m.index! + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
