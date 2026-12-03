import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { focusState, setFocus, touchesSelection, trackFocus } from './focus';

const make = (extensions: any[] = []) => EditorState.create({ doc: '### Title\nbody', selection: EditorSelection.cursor(3), extensions });

describe('touchesSelection', () => {
  it('counts the selection when the editor has no focus tracking (plain state)', () => {
    expect(touchesSelection(make(), 0, 9)).toBe(true);
    expect(touchesSelection(make(), 10, 14)).toBe(false);
  });
  it('shows nothing as being edited until the editor is focused', () => {
    const s = make(trackFocus);
    expect(s.field(focusState)).toBe(false);
    expect(touchesSelection(s, 0, 9)).toBe(false);
  });
  it('shows the line under the cursor once focused, and not other lines', () => {
    const s = make(trackFocus).update({ effects: setFocus.of(true) }).state;
    expect(touchesSelection(s, 0, 9)).toBe(true);
    expect(touchesSelection(s, 10, 14)).toBe(false);
  });
  it('goes back to fully rendered when focus is lost', () => {
    let s = make(trackFocus).update({ effects: setFocus.of(true) }).state;
    s = s.update({ effects: setFocus.of(false) }).state;
    expect(touchesSelection(s, 0, 9)).toBe(false);
  });
  it('keeps the focus value across ordinary edits', () => {
    let s = make(trackFocus).update({ effects: setFocus.of(true) }).state;
    s = s.update({ changes: { from: 0, insert: 'x' } }).state;
    expect(s.field(focusState)).toBe(true);
  });
});
