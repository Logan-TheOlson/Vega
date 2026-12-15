import { markdown } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { GFM } from '@lezer/markdown';
import { describe, expect, it } from 'vitest';
import { linkAt, relink } from './linkedit';

const make = (doc: string) => EditorState.create({ doc, extensions: [markdown({ extensions: GFM })] });

describe('linkAt', () => {
  it('finds the text and address of the link the position is in', () => {
    expect(linkAt(make('see [the site](https://a.b/c) now'), 8)).toEqual({ from: 4, to: 29, text: 'the site', url: 'https://a.b/c' });
  });
  it('finds nothing outside a link, or in a picture', () => {
    expect(linkAt(make('see [x](u) now'), 14)).toBe(null);
    expect(linkAt(make('![alt](pic.png)'), 3)).toBe(null);
  });
});

describe('relink', () => {
  it('builds the markdown', () => { expect(relink('a b', 'https://x.y')).toBe('[a b](https://x.y)'); });
  it('leaves just the text without an address, and cleans brackets and spaces', () => {
    expect(relink('a', '')).toBe('a');
    expect(relink('[a]', 'https://x.y/a b)')).toBe('[a](https://x.y/a%20b%29)');
  });
});
