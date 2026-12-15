import { markdown } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { GFM } from '@lezer/markdown';
import { describe, expect, it } from 'vitest';
import { hiddenMarks, NODE_POLICY, sourceMode, inSourceMode, setSourceMode } from './visibility';

const lang = markdown({ extensions: GFM });
const make = (doc: string) => EditorState.create({ doc, extensions: [lang, sourceMode] });

/** Notes that between them use every kind of markdown syntax, including the awkward ones. */
const CORPUS = [
  '# Title\n\nSome **bold**, *italic*, ***both***, ~~gone~~ and `code`.',
  '## Two ##\n### Three\n#### Four\n##### Five\n###### Six',
  'Setext one\n==========\n\nSetext two\n----------',
  '- a\n  - nested **b**\n    - deeper\n1. one\n2. two\n   1) inner',
  '> quote *em*\n> > nested quote\n> - list in quote',
  '- [ ] todo\n- [x] done **bold**',
  '---\n***\n___',
  '```js\nconst a = 1;\n```\n\n~~~\ntilde\n~~~\n\n    indented code',
  '[text](https://a.b "title") and [ref][1] and <https://a.b>\n\n[1]: https://a.b',
  '![alt](x.png) and \\*escaped\\* and \\# not heading',
  '| a | b |\n|---|:-:|\n| **x** | `y` |',
  'a line  \nbreak and a backslash\\\nbreak &amp; entity <b>html</b> <!-- c -->',
  '$x_1 + y_2$ and **bold** after',
  '**unclosed and *half'
];

describe('every parser node has a policy', () => {
  it('classifies all node types the markdown parser can make', () => {
    const names = (lang.language.parser as unknown as { nodeSet: { types: { name: string }[] } }).nodeSet.types.map((t) => t.name).filter((n) => n);
    expect(names.filter((n) => !(n in NODE_POLICY))).toEqual([]);
  });
});

describe('markers that hide are hidden', () => {
  it('hides every mark of a hidden kind that the core owns, in all of the corpus', () => {
    const OWNED = new Set(['HeaderMark', 'EmphasisMark', 'StrikethroughMark', 'Escape', 'HorizontalRule']);
    for (const doc of CORPUS) {
      const state = make(doc);
      const hidden = hiddenMarks(state, 0, doc.length, []);
      syntaxTree(state).iterate({
        enter: (n) => {
          if (!OWNED.has(n.name)) return;
          if (n.name === 'HeaderMark' && /^\s*#{1,6}\s*#*\s*$/.test(state.doc.lineAt(n.from).text)) return; // an empty heading shows its #
          const covered = hidden.some((h) => h.from <= n.from && h.to >= (n.name === 'Escape' ? n.from + 1 : n.to));
          expect(covered, `${n.name} at ${n.from} in ${JSON.stringify(doc)}`).toBe(true);
        }
      });
    }
  });
  it('hides inline code marks but not the marks of a fenced block', () => {
    const state = make('`a`\n\n```\nb\n```');
    const names = hiddenMarks(state, 0, state.doc.length, []).map((h) => state.sliceDoc(h.from, h.to));
    expect(names).toEqual(['`', '`']);
  });
  it('leaves an unclosed mark alone: it is not syntax until it parses', () => {
    const state = make('**unclosed');
    expect(hiddenMarks(state, 0, state.doc.length, [])).toEqual([]);
  });
  it('skips marks inside math', () => {
    const state = make('$a*b*c$');
    expect(hiddenMarks(state, 0, 7, [{ from: 0, to: 7, innerFrom: 1, innerTo: 6, display: false }])).toEqual([]);
  });
  it('collapses the underline of a setext heading and draws a rule for ---', () => {
    const h = hiddenMarks(make('Title\n=====\n\n---'), 0, 16, []);
    expect(h.map((x) => x.collapse)).toEqual(['line', 'rule']);
  });
  it('hides the backslash of an escape only', () => {
    const state = make('\\*x');
    expect(hiddenMarks(state, 0, 3, []).map((h) => state.sliceDoc(h.from, h.to))).toEqual(['\\']);
  });
});

describe('source mode', () => {
  it('is off, and turns on and off with its effect', () => {
    let s = make('x');
    expect(inSourceMode(s)).toBe(false);
    s = s.update({ effects: setSourceMode.of(true) }).state;
    expect(inSourceMode(s)).toBe(true);
    s = s.update({ effects: setSourceMode.of(false) }).state;
    expect(inSourceMode(s)).toBe(false);
  });
});

describe('the heading being edited', () => {
  it('keeps its # showing while its line is being edited, and hides the others', () => {
    const state = make('# One\n## Two');
    const on = (line: number) => (pos: number) => state.doc.lineAt(pos).number === line;
    expect(hiddenMarks(state, 0, state.doc.length, [], on(1)).map((h) => state.sliceDoc(h.from, h.to))).toEqual(['## ']);
    expect(hiddenMarks(state, 0, state.doc.length, [], on(2)).map((h) => state.sliceDoc(h.from, h.to))).toEqual(['# ']);
    expect(hiddenMarks(state, 0, state.doc.length, [])).toHaveLength(2);
  });
});
