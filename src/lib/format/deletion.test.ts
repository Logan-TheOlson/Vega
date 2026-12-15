import { markdown } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { GFM } from '@lezer/markdown';
import { describe, expect, it } from 'vitest';
import { blockStart, deletion } from './deletion';
import { hiddenMarks, sourceMode } from './visibility';

/** Runs Backspace (or Delete) on `doc` with the caret at `|`, returning the document after it (null if the default key would act). */
function press(doc: string, forward = false): string | null {
  const head = doc.indexOf('|');
  const text = doc.replace('|', '');
  const state = EditorState.create({ doc: text, extensions: [markdown({ extensions: GFM }), sourceMode] });
  const spec = (!forward && blockStart(state.update({ selection: { anchor: head } }).state)) || deletion(state, head, hiddenMarks(state, 0, text.length, []), forward);
  if (!spec) return null;
  return state.update({ selection: { anchor: head } }).state.update(spec as never).state.doc.toString();
}

describe('Backspace next to hidden marks', () => {
  it('leaves a letter inside the marks to the default, which deletes just that letter', () => { expect(press('a **bc|** d')).toBe(null); });
  it('removes the whole pair when the last letter goes', () => { expect(press('a **b|** d')).toBe('a  d'); });
  it('after the closing marks it deletes the visible letter before them', () => { expect(press('**ab**|')).toBe('**a**'); });
  it('at the start of bold it deletes the character before the marks', () => { expect(press('x **|ab**')).toBe('x**ab**'); });
  it('leaves ordinary typing to the default', () => { expect(press('plain te|xt')).toBe(null); });
  it('works the same for italic and code', () => { expect(press('*a|*')).toBe(''); expect(press('`a|`')).toBe(''); });
});

describe('Delete next to hidden marks', () => {
  it('removes the pair with the last letter, and leaves other letters to the default', () => { expect(press('**|ab**', true)).toBe(null); expect(press('**|a**', true)).toBe(''); });
});

describe('Backspace at the start of a block', () => {
  it('turns a heading into a paragraph', () => { expect(press('# |Title')).toBe('Title'); });
  it('turns a list item into a paragraph', () => { expect(press('- |item')).toBe('item'); });
  it('moves a nested item out a level', () => { expect(press('- a\n  - |b')).toBe('- a\n- b'); });
  it('turns a quote into a paragraph', () => { expect(press('> |q')).toBe('q'); });
});

describe('Backspace in an empty code block', () => {
  it('removes the whole block, since its fences are hidden', () => { expect(press('a\n\n```\n|\n```\nb')).toBe('a\n\nb'); });
});
