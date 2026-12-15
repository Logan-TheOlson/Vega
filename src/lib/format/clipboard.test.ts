import { markdown } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';
import { GFM } from '@lezer/markdown';
import { describe, expect, it } from 'vitest';
import { copyOf, renderedText } from './clipboard';
import { setSourceMode, sourceMode } from './visibility';

const make = (doc: string, from: number, to: number) => EditorState.create({ doc, selection: EditorSelection.range(from, to), extensions: [markdown({ extensions: GFM }), sourceMode] });

describe('copy', () => {
  it('copies what you see (a heading being edited shows its #), with the markdown kept for pasting back', () => {
    const c = copyOf(make('# Hi **there** `x`', 0, 18), []);
    expect(c).toEqual({ plain: '# Hi there x', raw: '# Hi **there** `x`' });
  });
  it('has nothing to change in plain text', () => { expect(copyOf(make('plain text', 0, 5), [])).toBe(null); });
  it('copies a part of a mark pair cleanly', () => { expect(copyOf(make('a **bold** b', 5, 12), [])?.plain).toBe('old b'); });
  it('copies raw in source mode', () => {
    const s = make('**x**', 0, 5).update({ effects: setSourceMode.of(true) }).state;
    expect(copyOf(s, [])).toBe(null);
  });
  it('removes hidden spans from text', () => { expect(renderedText('**a**', 0, [{ from: 0, to: 2, node: 'EmphasisMark' }, { from: 3, to: 5, node: 'EmphasisMark' }])).toBe('a'); });
});
