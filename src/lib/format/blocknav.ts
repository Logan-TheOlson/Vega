/**
 * Moving through a note with the arrow keys, past blocks that are drawn instead of typed in.
 * - A code block's fence lines are hidden, so the caret must never rest on one: it goes on to the first or last line of the code, or out of the block.
 * - A table is drawn as cells: arriving at it from above or below puts the caret in its first or last row, instead of leaving the selection beside a table that nothing shows.
 */
import { syntaxTree } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { tableField } from './table';
import { inSourceMode } from './visibility';

const FENCE = /^\s*(?:`{3,}|~{3,})\s*$/;

/** Where the caret should go instead of `head` (a fence line of a code block), or null to leave it. `prev` is where it was. */
export function fenceTarget(state: EditorState, prev: number, head: number): number | null {
  if (prev === head) return null;
  const doc = state.doc;
  let block: { from: number; to: number } | null = null;
  syntaxTree(state).iterate({ from: head, to: head, enter: (n) => { if (n.name === 'FencedCode' && n.from <= head && head <= n.to) block = { from: n.from, to: n.to }; } });
  if (!block) return null;
  const { from, to } = block as { from: number; to: number };
  const first = doc.lineAt(from), last = doc.lineAt(to);
  const closed = last.number > first.number && FENCE.test(last.text);
  const top = first.number + 1, bottom = closed ? last.number - 1 : last.number;
  const has = bottom >= top;
  const on = (l: { from: number; to: number }, p: number) => p >= l.from && p <= l.to;
  if (on(first, head)) {
    if (on(first, prev)) return null;
    if (prev < first.from) return has ? doc.line(top).from : null; // coming in from above
    return first.from > 0 ? first.from - 1 : has ? doc.line(top).from : null; // going out upward
  }
  if (closed && on(last, head)) {
    if (on(last, prev)) return null;
    if (prev > last.to) return has ? doc.line(bottom).to : null; // coming in from below
    return last.to < doc.length ? last.to + 1 : has ? doc.line(bottom).to : null; // going out downward
  }
  return null;
}

const enterTable = (view: EditorView, from: number, fromAbove: boolean) => {
  const el = [...view.contentDOM.querySelectorAll<HTMLElement>('.cm-table-render')].find((e) => view.posAtDOM(e) === from);
  if (!el) return;
  const cells = [...el.querySelectorAll<HTMLElement>('.cm-cell-text[contenteditable="true"]')];
  const rows = el.querySelectorAll('tr');
  const inRow = (c: HTMLElement) => c.closest('tr') === rows[fromAbove ? 0 : rows.length - 1];
  const cell = cells.find(inRow) ?? cells[fromAbove ? 0 : cells.length - 1];
  if (!cell) return;
  cell.focus();
  const sel = getSelection();
  if (sel) { sel.selectAllChildren(cell); fromAbove ? sel.collapseToStart() : sel.collapseToEnd(); }
};

/** Whether a fenced code block lies (even in part) between the two positions. */
const codeBetween = (state: EditorState, a: number, b: number) => {
  let found = false;
  syntaxTree(state).iterate({ from: Math.min(a, b), to: Math.max(a, b), enter: (n) => { if (n.name === 'FencedCode') found = true; return !found; } });
  return found;
};

/** Up and Down in and around code go one line at a time: the editor's own motion can step over a line next to the tucked-away fences. */
const lineByLine = (forward: boolean) => (view: EditorView) => {
  const state = view.state, sel = state.selection.main;
  if (!sel.empty || state.selection.ranges.length > 1 || inSourceMode(state)) return false;
  const line = state.doc.lineAt(sel.head), moved = view.moveVertically(sel, forward);
  const by = state.doc.lineAt(moved.head).number - line.number;
  if (Math.abs(by) <= 1 || Math.sign(by) !== (forward ? 1 : -1) || !codeBetween(state, sel.head, moved.head)) return false; // (the usual motion is right)
  const next = state.doc.line(line.number + (forward ? 1 : -1));
  view.dispatch({ selection: { anchor: Math.min(next.to, next.from + (sel.head - line.from)) }, scrollIntoView: true, userEvent: 'select' });
  return true;
};

/** Up and Down step into a table that is next in line (the editor's own motion would jump clean over a drawn table). */
const intoTable = (forward: boolean) => (view: EditorView) => {
  const state = view.state, sel = state.selection.main;
  if (!sel.empty || state.selection.ranges.length > 1 || inSourceMode(state)) return false;
  const moved = view.moveVertically(sel, forward).head;
  let hit: { from: number; to: number } | null = null;
  state.field(tableField).between(Math.min(sel.head, moved), Math.max(sel.head, moved) + 1, (from, to) => {
    if (forward ? sel.head < from && moved >= from : sel.head > to && moved <= to) hit = { from, to };
  });
  if (!hit) return false;
  enterTable(view, (hit as { from: number }).from, forward);
  return true;
};

export const blockNavigation: Extension = [
  keymap.of([
    { key: 'ArrowDown', run: (v) => lineByLine(true)(v) || intoTable(true)(v) },
    { key: 'ArrowUp', run: (v) => lineByLine(false)(v) || intoTable(false)(v) }
  ]),
  EditorState.transactionFilter.of((tr) => {
    if (!tr.selection || tr.docChanged || inSourceMode(tr.state)) return tr;
    const sel = tr.newSelection.main;
    if (!sel.empty || tr.newSelection.ranges.length > 1) return tr;
    const target = fenceTarget(tr.state, tr.startState.selection.main.head, sel.head);
    return target === null ? tr : [tr, { selection: { anchor: target }, sequential: false }];
  }),
  EditorView.updateListener.of((u) => {
    if (!u.selectionSet || u.docChanged || !u.view.hasFocus || inSourceMode(u.state)) return;
    const sel = u.state.selection.main;
    if (!sel.empty) return;
    const prev = u.startState.selection.main.head;
    u.state.field(tableField).between(sel.head, sel.head, (from, to) => {
      if (prev >= from && prev <= to) return false; // (already there)
      queueMicrotask(() => enterTable(u.view, from, prev < from));
      return false;
    });
  })
];
