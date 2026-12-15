import { syntaxTree } from '@codemirror/language';
import katex from 'katex';
import { StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { inlineParts, parseTable, type Align, type Table } from '../tablemd';
import { addCol, addRow, cellMarkdown, removeCol, removeRow, serialize, setAlign, setCell, type CellNode } from '../tableedit';
import { scanInline, styleString, TAG_CSS } from './inline';
import { inSourceMode } from './visibility';

/**
 * Tables are always drawn as tables and edited in place: type in a cell, Tab and Enter move between cells, and a small
 * menu adds and removes rows and columns and aligns a column. The markdown is never shown (source mode shows it).
 * A cell with HTML formatting (color, underline) is drawn with it but can only be edited in source mode.
 */

/** Where to put the caret once the table has been redrawn after an edit. */
let pending: { from: number; row: number; col: number } | null = null;

const hasHtml = (c: string) => c.includes('<');

/** A cell's HTML formatting drawn, with the tags themselves left out. */
function htmlCell(c: HTMLElement, text: string) {
  const tags = scanInline(text);
  const cuts = new Set<number>([0, text.length]);
  for (const t of tags) [t.openFrom, t.openTo, t.closeFrom, t.closeTo].forEach((x) => cuts.add(x));
  const at = [...cuts].sort((a, b) => a - b);
  for (let i = 0; i + 1 < at.length; i++) {
    const [a, b] = [at[i], at[i + 1]];
    if (tags.some((t) => (a >= t.openFrom && b <= t.openTo) || (a >= t.closeFrom && b <= t.closeTo))) continue; // (a tag itself)
    const css = tags.filter((t) => a >= t.openTo && b <= t.closeFrom).map((t) => (t.tag === 'span' ? styleString(t.style) : TAG_CSS[t.tag])).join(';');
    const s = document.createElement('span');
    s.textContent = text.slice(a, b);
    if (css) s.style.cssText = css;
    c.append(s);
  }
}

function fillCell(c: HTMLElement, text: string) {
  if (hasHtml(text)) { htmlCell(c, text); return; }
  for (const p of inlineParts(text)) {
    if (!p.style) { c.append(p.text); continue; }
    if (p.style === 'math') {
      const m = document.createElement('span');
      m.contentEditable = 'false';
      m.dataset.math = p.text;
      katex.render(p.text, m, { throwOnError: false, strict: false, trust: false });
      c.append(m);
      continue;
    }
    const e = document.createElement({ b: 'strong', i: 'em', s: 's', code: 'code' }[p.style]);
    e.textContent = p.text;
    c.append(e);
  }
}

/** What a cell holds now, as the tree `cellMarkdown` reads. */
function nodesOf(el: Node): CellNode[] {
  const out: CellNode[] = [];
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) { out.push({ text: n.textContent ?? '' }); return; }
    if (!(n instanceof HTMLElement)) return;
    if (n.dataset.math !== undefined) { out.push({ math: n.dataset.math }); return; }
    const tag = { STRONG: 'b', B: 'b', EM: 'i', I: 'i', S: 's', DEL: 's', STRIKE: 's', CODE: 'code' }[n.tagName] as 'b' | 'i' | 's' | 'code' | undefined;
    if (n.tagName === 'BR') out.push({ br: true });
    else if (tag) out.push({ tag, kids: nodesOf(n) });
    else out.push(...nodesOf(n)); // (a div or span the browser made)
  });
  return out;
}

class TableWidget extends WidgetType {
  constructor(readonly text: string, readonly table: Table) { super(); }
  eq(o: TableWidget) { return o.text === this.text; }
  ignoreEvent() { return true; }
  toDOM(view: EditorView) {
    const wrap = document.createElement('div');
    wrap.className = 'cm-table-render';
    const grid = this.table;
    const el = wrap.appendChild(document.createElement('table'));
    let last = { row: 0, col: 0 };
    const range = () => { const from = view.posAtDOM(wrap); return { from, to: from + this.text.length }; };
    const cellAt = (row: number, col: number) => el.rows[row]?.cells[col] as HTMLElement | undefined;

    /** Writes `next` into the note; the caret then goes to `focus` once the table is redrawn. */
    let done = false;
    const commit = (next: Table, focus?: { row: number; col: number }) => {
      const { from, to } = range(), md = serialize(next);
      if (md === this.text) { if (focus) cellAt(focus.row, focus.col)?.focus(); return; } // (nothing changed, so nothing is redrawn)
      done = true;
      pending = focus ? { from, ...focus } : null;
      view.dispatch({ changes: { from, to, insert: md }, userEvent: 'input.type' });
    };
    /** The caret leaves the table, to the line before or after it. */
    const leave = (after: boolean) => {
      const next = current();
      let { from, to } = range();
      if (next !== grid && !done) { const md = serialize(next); done = true; view.dispatch({ changes: { from, to, insert: md }, userEvent: 'input.type' }); to = from + md.length; }
      const at = after ? Math.min(view.state.doc.length, to + 1) : Math.max(0, from - 1);
      view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
      view.focus();
    };
    /** The table with what is in the cells now (only cells that were edited are rewritten). */
    const current = () => {
      let t = grid;
      for (let r = 0; r < el.rows.length; r++) {
        for (let c = 0; c < el.rows[r].cells.length; c++) {
          const cell = el.rows[r].cells[c];
          if (cell.contentEditable !== 'true') continue;
          const md = cellMarkdown(nodesOf(cell));
          const old = r === 0 ? t.head[c] : t.rows[r - 1][c];
          if (md !== old) t = setCell(t, r, c, md);
        }
      }
      return t;
    };
    const rows = grid.rows.length + 1;

    const cell = (tag: 'th' | 'td', text: string, align: Align, row: number, col: number) => {
      const c = document.createElement(tag);
      if (align) c.style.textAlign = align;
      fillCell(c, text);
      if (hasHtml(text)) { c.title = 'Formatted text: edit it in source view'; return c; }
      c.contentEditable = 'true';
      c.spellcheck = true;
      c.addEventListener('focus', () => { last = { row, col }; wrap.classList.add('editing'); });
      c.addEventListener('blur', (e) => {
        if (!wrap.contains(e.relatedTarget as Node | null)) wrap.classList.remove('editing');
        const next = current();
        if (next !== grid && wrap.isConnected && !done) commit(next);
      });
      c.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData?.getData('text/plain') ?? '').replace(/\s+/g, ' ')); });
      c.addEventListener('keydown', (e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (mod && !e.altKey && (e.key === 'b' || e.key === 'i')) { e.preventDefault(); document.execCommand(e.key === 'b' ? 'bold' : 'italic'); return; }
        if (e.key === 'Enter') { e.preventDefault(); go(row + 1, col, true); }
        else if (e.key === 'Tab') { e.preventDefault(); const k = row * grid.head.length + col + (e.shiftKey ? -1 : 1), n = grid.head.length; go(Math.floor(k / n), ((k % n) + n) % n, !e.shiftKey); }
        else if (e.key === 'Escape') { e.preventDefault(); leave(true); }
        else if (e.key === 'ArrowUp' && row === 0) { e.preventDefault(); leave(false); }
        else if (e.key === 'ArrowDown' && row === rows - 1) { e.preventDefault(); leave(true); }
      });
      return c;
    };
    /** Moves to a cell, adding a row when going past the last. */
    const go = (row: number, col: number, grow: boolean) => {
      if (row < 0 || col < 0) return;
      const next = current();
      if (row >= rows) { if (!grow) return; commit(addRow(next, next.rows.length), { row, col }); return; }
      if (next === grid) cellAt(row, col)?.focus();
      else commit(next, { row, col });
    };

    const head = el.createTHead().insertRow();
    grid.head.forEach((h, i) => head.append(cell('th', h, grid.align[i], 0, i)));
    const body = el.createTBody();
    grid.rows.forEach((r, j) => { const tr = body.insertRow(); r.forEach((c, i) => tr.append(cell('td', c, grid.align[i], j + 1, i))); });

    // the menu: rows, columns, alignment, and removing the table
    const tools = wrap.appendChild(document.createElement('div'));
    tools.className = 'cm-table-tools';
    const tool = (label: string, title: string, run: (t: Table, row: number, col: number) => Table | null) => {
      const b = tools.appendChild(document.createElement('button'));
      b.type = 'button'; b.textContent = label; b.title = title; b.setAttribute('aria-label', title);
      b.addEventListener('mousedown', (e) => e.preventDefault()); // (keeps the caret in its cell)
      b.addEventListener('click', () => {
        const t = current(), { row, col } = last;
        const next = run(t, row, col);
        if (next) commit(next, { row: Math.min(row, next.rows.length), col: Math.min(col, next.head.length - 1) });
        else { const { from, to } = range(); view.dispatch({ changes: { from, to: Math.min(view.state.doc.length, to + 1) }, userEvent: 'delete' }); }
      });
    };
    tool('+ row', 'Add a row below', (t, r) => addRow(t, r));
    tool('+ col', 'Add a column after', (t, _r, c) => addCol(t, c + 1));
    tool('− row', 'Remove this row', (t, r) => removeRow(t, r));
    tool('− col', 'Remove this column', (t, _r, c) => removeCol(t, c));
    tool('⇤', 'Align left', (t, _r, c) => setAlign(t, c, 'left'));
    tool('↔', 'Center', (t, _r, c) => setAlign(t, c, 'center'));
    tool('⇥', 'Align right', (t, _r, c) => setAlign(t, c, 'right'));
    tool('✕', 'Delete the table', () => null);

    const want = pending;
    if (want) {
      pending = null;
      requestAnimationFrame(() => {
        if (!wrap.isConnected) return;
        const c = cellAt(Math.min(want.row, el.rows.length - 1), Math.min(want.col, grid.head.length - 1));
        if (!c) return;
        c.focus();
        const sel = getSelection();
        if (sel && c.contentEditable === 'true') { sel.selectAllChildren(c); sel.collapseToEnd(); }
      });
    }
    return wrap;
  }
}

const build = (state: EditorState): DecorationSet => {
  const out: Range<Decoration>[] = [];
  if (inSourceMode(state)) return Decoration.none;
  syntaxTree(state).iterate({
    enter: (n) => {
      if (n.name !== 'Table') return;
      const text = state.sliceDoc(n.from, n.to), table = parseTable(text.split('\n'));
      if (table) out.push(Decoration.replace({ widget: new TableWidget(text, table), block: true }).range(n.from, n.to));
      return false;
    }
  });
  return Decoration.set(out);
};

export const tableField = StateField.define<DecorationSet>({
  create: build,
  update: (set, tr) =>
    tr.docChanged || syntaxTree(tr.state) !== syntaxTree(tr.startState) || inSourceMode(tr.state) !== inSourceMode(tr.startState)
      ? build(tr.state) : set,
  provide: (f) => EditorView.decorations.from(f)
});
