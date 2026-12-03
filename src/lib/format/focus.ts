/**
 * Whether the editor has focus. Formatting marks and formulas show their source only for the line or formula
 * being edited; with no focus nothing is being edited, so a freshly opened note shows fully rendered.
 */
import { StateEffect, StateField, type EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

export const setFocus = StateEffect.define<boolean>();

export const focusState = StateField.define<boolean>({
  create: () => false,
  update: (v, tr) => { for (const e of tr.effects) if (e.is(setFocus)) return e.value; return v; }
});

/** Add this to the editor's extensions. */
export const trackFocus = [focusState, EditorView.focusChangeEffect.of((_s, focused) => setFocus.of(focused))];

/** True when the selection touches [from, to] and the editor is focused. Editors without `trackFocus` count as focused. */
export const touchesSelection = (state: EditorState, from: number, to: number) =>
  state.field(focusState, false) !== false && state.selection.ranges.some((r) => r.from <= to && r.to >= from);
