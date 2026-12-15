import { markdown } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { GFM } from '@lezer/markdown';
import { describe, expect, it } from 'vitest';
import { fenceTarget } from './blocknav';

const DOC = 'above\n```js\ncode one\ncode two\n```\nbelow';
const state = EditorState.create({ doc: DOC, extensions: [markdown({ extensions: GFM })] });
const at = (s: string, off = 0) => DOC.indexOf(s) + off;

describe('the caret and a code block\'s fence lines', () => {
  it('goes to the first line of the code when moving down into the block', () => { expect(fenceTarget(state, at('above', 3), at('```js'))).toBe(at('code one')); });
  it('goes to the end of the last line of the code when moving up into the block', () => { expect(fenceTarget(state, at('below', 2), at('\n```\nbelow', 1))).toBe(at('code two', 8)); });
  it('leaves the block upward from the first line, and downward from the last', () => {
    expect(fenceTarget(state, at('code one', 3), at('```js', 5))).toBe(at('above', 5));
    expect(fenceTarget(state, at('code two', 3), at('\n```\nbelow', 1))).toBe(at('below'));
  });
  it('leaves other places alone', () => {
    expect(fenceTarget(state, 1, 3)).toBe(null);
    expect(fenceTarget(state, at('code one'), at('code one', 4))).toBe(null);
  });
});
