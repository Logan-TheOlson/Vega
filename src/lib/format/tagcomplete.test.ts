import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { tagComplete } from './tagcomplete';
import { partialTag, suggestTags } from '../tags';

const known = [{ tag: 'exam', count: 3 }, { tag: 'example', count: 1 }, { tag: 'chem', count: 2 }, { tag: 'Extra', count: 1 }];

/** An editor with the cursor at `|`; `press` runs the key the way the editor would, and `text` is the document with the cursor. */
function editor(text: string) {
  const at = text.indexOf('|');
  let state = EditorState.create({ doc: text.replace('|', ''), selection: { anchor: at }, extensions: [tagComplete(() => known)] });
  const view = { get state() { return state; }, dispatch: (spec: any) => { state = state.update(spec).state; } } as any;
  const keys = state.facet(keymap).flat();
  return {
    press(key: string) { const b = keys.find((k) => k.key === key)!; return !!b.run!(view); },
    type(s: string) { view.dispatch({ changes: { from: state.selection.main.head, insert: s }, selection: { anchor: state.selection.main.head + s.length }, userEvent: 'input.type' }); },
    get text() { const h = state.selection.main.head, d = state.doc.toString(); return d.slice(0, h) + '|' + d.slice(h); }
  };
}

describe('tag suggestions', () => {
  it('finds the tag being typed', () => {
    expect(partialTag('note #ex')).toEqual({ start: 6, prefix: 'ex' });
    expect(partialTag('# Heading')).toBeNull();
    expect(partialTag('#')).toBeNull();
    expect(partialTag('see http://x.test/#fr')).toBeNull();
  });
  it('lists known tags that continue it, most used first, ignoring case', () => {
    expect(suggestTags('ex', known)).toEqual(['exam', 'example', 'Extra']);
    expect(suggestTags('EXAM', known)).toEqual(['example']); // the same tag is not offered again
    expect(suggestTags('zz', known)).toEqual([]);
  });
});

describe('Tab on a tag', () => {
  it('puts in the first suggestion, then cycles', () => {
    const e = editor('study #ex|');
    e.type(''); // a plain update so the field sees the cursor
    expect(e.press('Tab')).toBe(true);
    expect(e.text).toBe('study #exam|');
    e.press('Tab');
    expect(e.text).toBe('study #example|');
    e.press('Tab');
    expect(e.text).toBe('study #Extra|');
    e.press('Tab');
    expect(e.text).toBe('study #exam|'); // round again
    e.press('Shift-Tab');
    expect(e.text).toBe('study #Extra|');
  });
  it('does nothing (and leaves Tab to other keys) when nothing is suggested', () => {
    const e1 = editor('plain text|');
    expect(e1.press('Tab')).toBe(false);
    const e2 = editor('#zz|');
    expect(e2.press('Tab')).toBe(false);
  });
  it('ends when something else is typed', () => {
    const e = editor('#ex|');
    e.type('');
    e.press('Tab');
    expect(e.text).toBe('#exam|');
    e.type('p'); // now "#examp", which continues "#example"
    expect(e.press('Tab')).toBe(true);
    expect(e.text).toBe('#example|');
    e.type(' done');
    expect(e.press('Tab')).toBe(false);
  });
  it('Esc closes the suggestions', () => {
    const e = editor('#ex|');
    e.type('');
    expect(e.press('Escape')).toBe(true);
    expect(e.press('Tab')).toBe(false);
    expect(e.press('Escape')).toBe(false);
  });
});
