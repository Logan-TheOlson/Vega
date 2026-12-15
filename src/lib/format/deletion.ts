/**
 * Backspace and Delete in a note whose marks are hidden. They act on what you can see: the character before or after the
 * caret, never a hidden `*` or `#`. When that leaves a pair of marks with nothing between, the pair goes too, so no lone
 * mark is left behind. At the start of a block's text, Backspace takes off the block formatting (see commands.ts).
 */
import { syntaxTree } from '@codemirror/language';
import { Prec, findClusterBreak, type EditorState, type TransactionSpec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import type { MathRange } from '../latex/mathmode';
import { blockOf, indentList, setBlock } from './commands';
import { headingBeingEdited, hiddenMarks, inSourceMode, type Hidden } from './visibility';

/** The edit a Backspace (or Delete, if `forward`) at `head` makes, or null to leave it to the default. `hidden` are the marks hidden near `head`. */
export function deletion(state: EditorState, head: number, hidden: Hidden[], forward: boolean): TransactionSpec | null {
  const marks = hidden.filter((h) => !h.collapse);
  // step over the hidden marks next to the caret, to the character you can see
  let at = head, skipped = false;
  for (let moved = true; moved; ) {
    moved = false;
    for (const h of marks) if (forward ? h.from === at : h.to === at) { at = forward ? h.to : h.from; moved = skipped = true; }
  }
  const doc = state.doc;
  if (forward ? at >= doc.length : at <= 0) return null;
  let from = forward ? at : findClusterBreak(doc.sliceString(0, at), at, false), to = forward ? findClusterBreak(doc.toString(), at, true) : at;
  // a character on the other side of a line break is not a mark's business
  if (doc.sliceString(from, to).includes('\n')) return skipped ? { selection: { anchor: from } } : null;
  // a pair of marks with nothing left between them goes too
  let collapsed = false;
  for (let again = true; again; ) {
    again = false;
    const open = marks.find((h) => h.to === from && h.owner), close = marks.find((h) => h.from === to && h.owner);
    if (open && close && open.owner!.from === close.owner!.from && open.owner!.to === close.owner!.to && open.node === close.node) {
      from = open.from; to = close.to; again = collapsed = true;
    }
  }
  if (!skipped && !collapsed) return null;
  return { changes: { from, to }, selection: { anchor: from }, userEvent: forward ? 'delete.forward' : 'delete.backward', scrollIntoView: true };
}

/** The fenced code block with nothing in it that the caret is in (its fences are hidden, so Backspace removes it whole). */
function emptyCodeBlock(state: EditorState, pos: number): { from: number; to: number } | null {
  for (let n: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(state).resolveInner(pos, 0); n; n = n.parent) {
    if (n.name !== 'FencedCode') continue;
    const first = state.doc.lineAt(n.from), last = state.doc.lineAt(n.to);
    const body = state.sliceDoc(first.to, last.from).trim();
    return !body && pos > first.to - 0 && last.number - first.number <= 2 ? { from: n.from, to: n.to } : null;
  }
  return null;
}

/** At the start of a block's text, Backspace takes the block formatting off: a nested item moves out a level; anything else becomes a paragraph. */
export function blockStart(state: EditorState): TransactionSpec | null {
  const sel = state.selection.main;
  if (!sel.empty) return null;
  const empty = emptyCodeBlock(state, sel.head);
  if (empty) return { changes: { from: empty.from, to: Math.min(state.doc.length, empty.to + 1) }, selection: { anchor: empty.from }, userEvent: 'delete.backward' };
  const line = state.doc.lineAt(sel.head);
  const b = blockOf(line.text);
  if (b.kind === 'p' || sel.head !== line.from + b.indent.length + b.markerLength) return null;
  const nested = b.indent.length > 0 && (b.kind === 'bullet' || b.kind === 'check' || b.kind === 'number');
  return nested ? indentList(state, -1) : setBlock(state, 'p');
}

export function deletionKeys(math: (state: EditorState) => MathRange[]) {
  const key = (forward: boolean) => (view: EditorView) => {
    const { state } = view;
    const r = state.selection.main;
    if (inSourceMode(state) || state.selection.ranges.length > 1 || !r.empty) return false;
    const line = state.doc.lineAt(r.head);
    const near = hiddenMarks(state, Math.max(0, line.from - 1), Math.min(state.doc.length, line.to + 1), math(state), headingBeingEdited(state));
    const spec = (!forward && blockStart(state)) || deletion(state, r.head, near, forward);
    if (!spec) return false;
    view.dispatch(spec);
    return true;
  };
  return Prec.high(keymap.of([{ key: 'Backspace', run: key(false) }, { key: 'Delete', run: key(true) }]));
}
