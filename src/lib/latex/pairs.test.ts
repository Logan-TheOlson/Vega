import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';

/** Runs the Backspace key of the pair-closing keymap on a document with the cursor at `|`. */
function backspace(text: string): string {
  const at = text.indexOf('|');
  let state = EditorState.create({
    doc: text.replace('|', ''),
    selection: { anchor: at },
    extensions: [closeBrackets(), EditorState.languageData.of(() => [{ closeBrackets: { brackets: ['(', '[', '{', '$'] } }])]
  });
  const view = { get state() { return state; }, dispatch: (tr: any) => { state = tr.state ?? state.update(tr).state; } } as any;
  const bind = closeBracketsKeymap.find((k) => k.key === 'Backspace')!;
  bind.run!(view);
  return state.doc.toString().slice(0, state.selection.main.head) + '|' + state.doc.toString().slice(state.selection.main.head);
}

describe('Backspace on an opening bracket', () => {
  it('removes its pair as well', () => {
    expect(backspace('$|$')).toBe('|');
    expect(backspace('a ($|$) b')).toBe('a (|) b');
    expect(backspace('(|)')).toBe('|');
    expect(backspace('x[|]y')).toBe('x|y');
    expect(backspace('{|}')).toBe('|');
  });
  it('leaves a lone bracket or a non-empty pair alone', () => {
    expect(backspace('$|')).toBe('$|'); // untouched here; the default key deletes it
    expect(backspace('$a|$')).toBe('$a|$'); // not directly between them
  });
});
