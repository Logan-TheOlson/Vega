import { cursorCharLeft, cursorCharRight, selectCharLeft, selectCharRight } from '@codemirror/commands';
import { Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { crossesOnlyHidden, type Span } from './marks';

/** The text between `lo` and `hi` that is drawn as nothing (hidden marks; pictures, checkboxes and formulas are drawn, so they do not count). */
function hiddenBetween(view: EditorView, lo: number, hi: number): Span[] {
  const out: Span[] = [];
  for (const get of view.state.facet(EditorView.atomicRanges)) {
    get(view).between(lo, hi, (from, to, value) => {
      if (to > from && !(value as unknown as { spec?: { widget?: unknown } }).spec?.widget) out.push({ from, to });
    });
  }
  return out;
}

/**
 * An arrow key that never looks like it did nothing. The cursor jumps over a hidden mark in one go, so with `**` hidden
 * the two places either side of it look the same; when a step only crossed hidden text, take another until the cursor
 * has visibly moved.
 */
const step = (move: (v: EditorView) => boolean, extend: boolean) => (view: EditorView) => {
  const sel = view.state.selection;
  if (sel.ranges.length > 1 || (!extend && !sel.main.empty)) return false; // (the usual behavior)
  for (let i = 0; i < 6; i++) {
    const before = view.state.selection.main.head;
    if (!move(view)) return i > 0;
    const after = view.state.selection.main.head;
    if (after === before || !crossesOnlyHidden(before, after, hiddenBetween(view, Math.min(before, after), Math.max(before, after)))) break;
  }
  return true;
};

export const stepOverHidden = Prec.high(keymap.of([
  { key: 'ArrowLeft', run: step(cursorCharLeft, false) },
  { key: 'ArrowRight', run: step(cursorCharRight, false) },
  { key: 'Shift-ArrowLeft', run: step(selectCharLeft, true) },
  { key: 'Shift-ArrowRight', run: step(selectCharRight, true) }
]));
