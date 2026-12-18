import { syntaxTree } from '@codemirror/language';
import katex from 'katex';
import { KATEX_OPTIONS } from '../latex/katexOptions';
import { StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { inlineParts, parseTable, type Align, type Table } from '../tablemd';
import { addCol, addRow, cellMarkdown, parseSizes, removeCol, removeRow, resizeCol, resizeRow, serialize, setAlign, setCell, type CellNode } from '../tableedit';
import { scanInline, styleString, TAG_CSS } from './inline';
import { inSourceMode } from './visibility';

/**
 * Tables are always drawn as tables and edited in place: type in a cell, Tab and Enter move between cells, and a small
 * menu adds and removes rows and columns and aligns a column. The markdown is never shown (source mode shows it).
 * A cell with HTML formatting (color, underline) is drawn with it but can only be edited in source mode.
 */

/** Whether the caret is at the start or the end of a cell's content (collapsed), or neither. A formula counts as content, however it was drawn. */
function caretAt(box: HTMLElement): 'start' | 'end' | null {
  const sel = getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed || !box.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0), probe = document.createRange();
  const has = (range: globalThis.Range) => { const f = range.cloneContents(); return !!f.textContent || !!f.querySelector('[data-math]'); };
  probe.selectNodeContents(box);
  probe.setEnd(r.startContainer, r.startOffset);
  if (!has(probe)) return 'start';
  probe.selectNodeContents(box);
  probe.setStart(r.endContainer, r.endOffset);
  return has(probe) ? null : 'end';
}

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
      katex.render(p.text, m, KATEX_OPTIONS);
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
    const textOf = (td: HTMLElement) => td.querySelector('.cm-cell-text') as HTMLElement;
    const cellAt = (row: number, col: number) => { const td = el.rows[row]?.cells[col] as HTMLElement | undefined; return td && textOf(td); };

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
      // (a table at the very start or end of the note gets an empty line to step out to)
      if (after && to >= view.state.doc.length) view.dispatch({ changes: { from: to, insert: '\n' } });
      if (!after && from === 0) { view.dispatch({ changes: { from: 0, insert: '\n' } }); view.dispatch({ selection: { anchor: 0 }, scrollIntoView: true }); view.focus(); return; }
      const at = after ? Math.min(view.state.doc.length, to + 1) : Math.max(0, from - 1);
      view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
      view.focus();
    };
    /** The table with what is in the cells now (only cells that were edited are rewritten). */
    const current = () => {
      let t = grid;
      for (let r = 0; r < el.rows.length; r++) {
        for (let c = 0; c < el.rows[r].cells.length; c++) {
          const cell = textOf(el.rows[r].cells[c]);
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
      const td = document.createElement(tag);
      if (align) td.style.textAlign = align;
      // the text sits in its own box, so the resize grips on the cell are not part of what is typed in
      const c = td.appendChild(document.createElement('div'));
      c.className = 'cm-cell-text';
      fillCell(c, text);
      if (hasHtml(text)) { td.title = 'Formatted text: edit it in source view'; return td; }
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
        else if (e.key === 'ArrowUp') { e.preventDefault(); if (row === 0) leave(false); else go(row - 1, col, false); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); if (row === rows - 1) leave(true); else go(row + 1, col, false); }
        else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.shiftKey && !mod && !e.altKey && caretAt(c) === (e.key === 'ArrowLeft' ? 'start' : 'end')) {
          // at the edge of a cell's text, the arrow goes on to the next cell (and out of the table at its ends)
          e.preventDefault();
          const k = row * grid.head.length + col + (e.key === 'ArrowLeft' ? -1 : 1), n = grid.head.length;
          if (k < 0) leave(false); else if (k >= n * rows) leave(true); else go(Math.floor(k / n), k % n, false);
        }
      });
      return td;
    };
    /** Moves to a cell, adding a row when going past the last. */
    const go = (row: number, col: number, grow: boolean) => {
      if (row < 0 || col < 0) return;
      const next = current();
      if (row >= rows) { if (!grow) return; commit(addRow(next, next.rows.length), { row, col }); return; }
      if (next === grid) cellAt(row, col)?.focus();
      else commit(next, { row, col });
    };

    // dragged sizes: columns by a colgroup, rows by their height
    const sz = grid.sizes;
    const colgroup = el.appendChild(document.createElement('colgroup'));
    grid.head.forEach((_, i) => { const w = sz?.cols[i]; const c = colgroup.appendChild(document.createElement('col')); if (w) c.style.width = `${w}px`; });
    const fitWidth = () => {
      const ws = [...colgroup.children].map((c) => parseFloat((c as HTMLElement).style.width) || 0);
      if (ws.some(Boolean)) { el.style.tableLayout = 'fixed'; el.style.width = `${ws.reduce((a, w) => a + (w || 120), 0)}px`; } else { el.style.tableLayout = ''; el.style.width = ''; }
    };
    fitWidth();
    /** A drag on a grip: `apply` shows the size as it follows the pointer, `done` writes it into the note (a double-click resets it). */
    const grip = (cls: string, title: string, start: () => number, axis: 'x' | 'y', apply: (v: number) => void, done: (v: number | null) => void) => {
      const g = document.createElement('span');
      g.className = `cm-tbl-grip ${cls}`;
      g.title = title;
      g.contentEditable = 'false';
      g.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
      g.addEventListener('dblclick', (e) => { e.preventDefault(); e.stopPropagation(); done(null); });
      g.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        const p0 = axis === 'x' ? e.clientX : e.clientY, v0 = start();
        let v = v0, frame = 0;
        g.setPointerCapture(e.pointerId);
        wrap.classList.add('resizing');
        const show = () => { frame = 0; apply(v); };
        const move = (m: PointerEvent) => { v = Math.max(axis === 'x' ? 40 : 24, v0 + (axis === 'x' ? m.clientX : m.clientY) - p0); if (!frame) frame = requestAnimationFrame(show); };
        const up = () => {
          g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
          cancelAnimationFrame(frame);
          wrap.classList.remove('resizing');
          apply(v);
          done(Math.round(v));
        };
        g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
      });
      return g;
    };
    const colGrip = (col: number) => grip('cm-tbl-col', 'Drag to resize the column (double-click for automatic)', () => (el.rows[0].cells[col] as HTMLElement).getBoundingClientRect().width, 'x',
      (v) => { (colgroup.children[col] as HTMLElement).style.width = `${v}px`; fitWidth(); }, (v) => commit(resizeCol(current(), col, v)));
    const rowGrip = (row: number) => grip('cm-tbl-row', 'Drag to resize the row (double-click for automatic)', () => el.rows[row].getBoundingClientRect().height, 'y',
      (v) => { el.rows[row].style.height = `${v}px`; }, (v) => commit(resizeRow(current(), row, v)));

    const head = el.createTHead().insertRow();
    grid.head.forEach((h, i) => { const c = cell('th', h, grid.align[i], 0, i); c.append(colGrip(i)); head.append(c); });
    if (sz?.rows[0]) head.style.height = `${sz.rows[0]}px`;
    const body = el.createTBody();
    grid.rows.forEach((r, j) => {
      const tr = body.insertRow();
      r.forEach((c, i) => tr.append(cell('td', c, grid.align[i], j + 1, i)));
      if (sz?.rows[j + 1]) tr.style.height = `${sz.rows[j + 1]}px`;
    });
    // a row's grip sits on the bottom edge of its first cell, and the header's too
    for (let r = 0; r < el.rows.length; r++) el.rows[r].cells[0].append(rowGrip(r));

    // the menu: rows, columns, alignment, and removing the table
    const tools = wrap.appendChild(document.createElement('div'));
    tools.className = 'cm-table-tools';
    const svg = (d: string) => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const tool = (icon: string, title: string, run: (t: Table, row: number, col: number) => Table | null, gap = false) => {
      const b = tools.appendChild(document.createElement('button'));
      b.type = 'button'; b.innerHTML = icon; b.title = title; b.setAttribute('aria-label', title);
      if (gap) b.className = 'gap';
      b.addEventListener('mousedown', (e) => e.preventDefault()); // (keeps the caret in its cell)
      b.addEventListener('click', () => {
        const t = current(), { row, col } = last;
        const next = run(t, row, col);
        if (next) commit(next, { row: Math.min(row, next.rows.length), col: Math.min(col, next.head.length - 1) });
        else { const { from, to } = range(); view.dispatch({ changes: { from, to: Math.min(view.state.doc.length, to + 1) }, userEvent: 'delete' }); }
      });
    };
    tool(svg('M4 6h16M4 12h10M4 18h16M19 9v6M16 12h6'), 'Add a row below', (t, r) => addRow(t, r));
    tool(svg('M4 6h16M4 12h10M4 18h16M16 12h6'), 'Remove this row', (t, r) => removeRow(t, r));
    tool(svg('M6 4v16M12 4v10M18 4v16M9 19h6M12 16v6'), 'Add a column after', (t, _r, c) => addCol(t, c + 1), true);
    tool(svg('M6 4v16M12 4v10M18 4v16M9 19h6'), 'Remove this column', (t, _r, c) => removeCol(t, c));
    tool(svg('M4 6h16M4 10h10M4 14h16M4 18h10'), 'Align left', (t, _r, c) => setAlign(t, c, 'left'), true);
    tool(svg('M4 6h16M7 10h10M4 14h16M7 18h10'), 'Center', (t, _r, c) => setAlign(t, c, 'center'));
    tool(svg('M4 6h16M10 10h10M4 14h16M10 18h10'), 'Align right', (t, _r, c) => setAlign(t, c, 'right'));
    tool(svg('M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13'), 'Delete the table', () => null, true);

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
      // a comment line right above holds the sizes that were dragged; it belongs to the table
      const above = n.from > 0 ? state.doc.lineAt(n.from - 1) : null, sizes = above ? parseSizes(above.text) : null;
      const from = sizes && above ? above.from : n.from;
      const lines = state.sliceDoc(from, n.to).split('\n'), table = parseTable(sizes ? lines.slice(1) : lines);
      if (table) out.push(Decoration.replace({ widget: new TableWidget(lines.join('\n'), sizes ? { ...table, sizes } : table), block: true }).range(from, n.to));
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
