import { markdown } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';
import { GFM } from '@lezer/markdown';
import { describe, expect, it } from 'vitest';
import {
  activeFormats, blockOf, clearFormatting, indentList, insertBlocks, insertLink, insertTable, moveInTable, setAlign, setBlock, setStyle,
  indentText, setBullet, setNumbered, insertCodeBlock, insertDivider, toggleBold, toggleCode, toggleItalic, toggleStrike, toggleSub, toggleSup, toggleUnderline, type Spec
} from './commands';

/** "ab[cd]ef" is a selection; "ab|cd" is a cursor. */
function make(marked: string): EditorState {
  const sel = marked.match(/\[(.*?)\]/s);
  const exts = [markdown({ extensions: GFM })];
  if (sel && !marked.includes('|')) {
    const from = marked.indexOf('[');
    return EditorState.create({ doc: marked.replace('[', '').replace(']', ''), selection: EditorSelection.single(from, from + sel[1].length), extensions: exts });
  }
  const mark = marked.includes('¦') ? '¦' : '|'; // tables use pipes themselves, so ¦ marks the cursor there
  const at = marked.indexOf(mark);
  return EditorState.create({ doc: marked.replace(mark, ''), selection: EditorSelection.single(at), extensions: exts });
}
const show = (s: EditorState) => {
  const { from, to } = s.selection.main;
  const d = s.doc.toString();
  return from === to ? d.slice(0, from) + (d.includes('| ---') ? '¦' : '|') + d.slice(from) : d.slice(0, from) + '[' + d.slice(from, to) + ']' + d.slice(to);
};
/** Runs a command on a marked document and shows the result the same way. */
const run = (marked: string, cmd: (s: EditorState) => Spec) => {
  const s = make(marked);
  const spec = cmd(s);
  return spec ? show(s.update(spec).state) : null;
};

describe('stepping out of a mark with its shortcut', () => {
  it('moves past the closing marker when the cursor is at the end of marked text', () => {
    expect(run('a **bold|** b', toggleBold)).toBe('a **bold**| b');
    expect(run('a *it|* b', toggleItalic)).toBe('a *it*| b');
    expect(run('a ~~gone|~~ b', toggleStrike)).toBe('a ~~gone~~| b');
    expect(run('a <u>under|</u> b', toggleUnderline)).toBe('a <u>under</u>| b');
  });
  it('still removes the mark from a word when the cursor is inside it', () => {
    expect(run('a **bo|ld** b', toggleBold)).toBe('a bo|ld b');
  });
  it('steps out of the italic of bold italic text, leaving the bold', () => {
    expect(run('a ***both|*** b', toggleItalic)).toBe('a ***both*|** b');
  });
});

describe('bold, italic, strike, underline', () => {
  it('wraps the selection and keeps it selected', () => {
    expect(run('a [bc] d', toggleBold)).toBe('a **[bc]** d');
    expect(run('a [bc] d', toggleItalic)).toBe('a *[bc]* d');
    expect(run('a [bc] d', toggleStrike)).toBe('a ~~[bc]~~ d');
    expect(run('a [bc] d', toggleUnderline)).toBe('a <u>[bc]</u> d');
    expect(run('a [bc] d', toggleCode)).toBe('a `[bc]` d');
    expect(run('a [bc] d', toggleSup)).toBe('a <sup>[bc]</sup> d');
    expect(run('a [bc] d', toggleSub)).toBe('a <sub>[bc]</sub> d');
  });
  it('switches it off again', () => {
    expect(run('a **[bc]** d', toggleBold)).toBe('a [bc] d');
    expect(run('a ~~[bc]~~ d', toggleStrike)).toBe('a [bc] d');
    expect(run('a <u>[bc]</u> d', toggleUnderline)).toBe('a [bc] d');
    expect(run('a `[bc]` d', toggleCode)).toBe('a [bc] d');
    expect(run('a <sup>[bc]</sup> d', toggleSup)).toBe('a [bc] d');
  });
  it('bold and italic do not undo each other', () => {
    expect(run('a **[bc]** d', toggleItalic)).toBe('a ***[bc]*** d');
    expect(run('a ***[bc]*** d', toggleItalic)).toBe('a **[bc]** d');
    expect(run('a ***[bc]*** d', toggleBold)).toBe('a *[bc]* d');
    expect(run('a *[bc]* d', toggleBold)).toBe('a ***[bc]*** d');
  });
  it('with no selection it acts on the word under the cursor', () => {
    expect(run('one tw|o three', toggleBold)).toBe('one **tw|o** three');
  });
  it('with no word it leaves a pair to type into', () => {
    expect(run('a | b', toggleBold)).toBe('a **|** b');
  });
  it('keeps list markers and headings outside the formatting', () => {
    expect(run('[- item one]', toggleBold)).toBe('[- **item one]**');
    expect(run('[# Title]', toggleItalic)).toBe('[# *Title]*');
  });
  it('formats each line of a multi-line selection', () => {
    expect(run('[one\n\ntwo]', toggleBold)).toBe('**[one**\n\n**two]**');
  });
});

describe('color, size, font', () => {
  it('wraps in a styled span', () => {
    expect(run('a [bc] d', (s) => setStyle(s, 'color', '#e55'))).toBe('a <span style="color:#e55">[bc]</span> d');
  });
  it('adds to and changes the span that is already there', () => {
    expect(run('<span style="color:#e55">[bc]</span>', (s) => setStyle(s, 'font-size', '20px'))).toBe('<span style="color:#e55;font-size:20px">[bc]</span>');
    expect(run('<span style="color:#e55">[bc]</span>', (s) => setStyle(s, 'color', '#00f'))).toBe('<span style="color:#00f">[bc]</span>');
  });
  it('removes a property, and the span when it is empty', () => {
    expect(run('<span style="color:#e55;font-size:20px">[bc]</span>', (s) => setStyle(s, 'color', null))).toBe('<span style="font-size:20px">[bc]</span>');
    expect(run('<span style="color:#e55">[bc]</span>', (s) => setStyle(s, 'color', null))).toBe('[bc]');
  });
  it('does nothing to clear what is not there', () => {
    expect(run('a [bc] d', (s) => setStyle(s, 'color', null))).toBeNull();
  });
});

describe('blocks', () => {
  it('reads the kind of a line', () => {
    expect(blockOf('## Hi').kind).toBe('h2');
    expect(blockOf('  - a').kind).toBe('bullet');
    expect(blockOf('- [ ] a').kind).toBe('check');
    expect(blockOf('3. a').kind).toBe('number');
    expect(blockOf('> q').kind).toBe('quote');
    expect(blockOf('plain').kind).toBe('p');
  });
  it('makes headings and removes them', () => {
    expect(run('Ti|tle', (s) => setBlock(s, 'h1'))).toBe('# Ti|tle');
    expect(run('# Ti|tle', (s) => setBlock(s, 'h1'))).toBe('Ti|tle');
    expect(run('# Ti|tle', (s) => setBlock(s, 'h2'))).toBe('## Ti|tle');
    expect(run('# Ti|tle', (s) => setBlock(s, 'p'))).toBe('Ti|tle');
  });
  it('makes lists across lines, numbering them', () => {
    expect(run('[a\nb\nc]', (s) => setBlock(s, 'bullet'))).toBe('- [a\n- b\n- c]');
    expect(run('[a\nb]', (s) => setBlock(s, 'number'))).toBe('1. [a\n2. b]');
    expect(run('[a\nb]', (s) => setBlock(s, 'check'))).toBe('- [ ] [a\n- [ ] b]');
  });
  it('switches a bullet list to a numbered one and back off', () => {
    expect(run('[- a\n- b]', (s) => setBlock(s, 'number'))).toBe('[1. a\n2. b]');
    expect(run('[- a\n- b]', (s) => setBlock(s, 'bullet'))).toBe('[a\nb]');
  });
  it('makes a quote', () => {
    expect(run('hi|', (s) => setBlock(s, 'quote'))).toBe('> hi|');
  });
});

describe('indent', () => {
  it('nests and un-nests list items', () => {
    expect(run('- a|', (s) => indentList(s, 1))).toBe('  - a|');
    expect(run('  - a|', (s) => indentList(s, -1))).toBe('- a|');
    expect(run('1. a|', (s) => indentList(s, 1))).toBe('   1. a|');
  });
  it('leaves other lines alone', () => {
    expect(run('plain|', (s) => indentList(s, 1))).toBeNull();
    expect(run('- a|', (s) => indentList(s, -1))).toBeNull();
  });
});

describe('alignment', () => {
  it('adds a comment at the end of the line', () => {
    expect(run('Ti|tle', (s) => setAlign(s, 'center'))).toBe('Ti|tle <!--center-->');
    expect(run('# Ti|tle', (s) => setAlign(s, 'right'))).toBe('# Ti|tle <!--right-->');
  });
  it('changes and removes it', () => {
    expect(run('T|itle <!--center-->', (s) => setAlign(s, 'right'))).toBe('T|itle <!--right-->');
    expect(run('T|itle <!--center-->', (s) => setAlign(s, 'left'))).toBe('T|itle');
    // a line of pictures is centered already; choosing left has to say so
    expect(run('|![a](images/0123456789abcdef.png)', (s) => setAlign(s, 'center'))).toBeNull(); // nothing to change
    expect(run('|![a](images/0123456789abcdef.png)', (s) => setAlign(s, 'left'))).toBe('|![a](images/0123456789abcdef.png) <!--left-->');
  });
  it('formatting does not reach into the comment', () => {
    expect(run('[Title <!--center-->]', toggleBold)).toBe('**[Title** <!--center-->]');
  });
});

describe('clearFormatting', () => {
  it('removes markers, spans and alignment', () => {
    expect(run('[**a** <u>b</u> <span style="color:red">c</span> ~~d~~ <!--center-->]', clearFormatting)).toBe('[a b c d]');
  });
  it('leaves multiplication inside math alone', () => {
    expect(run('[**a** $x * y$]', clearFormatting)).toBe('[a $x * y$]');
  });
});

describe('links and tables', () => {
  it('turns the selection into a link', () => {
    expect(run('see [this] page', (s) => insertLink(s, 'https://x.org'))).toBe('see [[this]](https://x.org) page'.replace('[[this]]', '[[this]]'));
  });
  it('makes a table the cursor can start typing in', () => {
    const s = make('|');
    const next = s.update(insertTable(s, 3, 2)!).state;
    expect(next.doc.toString()).toBe('| Column 1 | Column 2 |\n| --- | --- |\n|   |   |\n|   |   |\n');
    expect(next.sliceDoc(next.selection.main.from, next.selection.main.to)).toBe('Column 1');
  });
  it('moves between cells with Tab, and adds a row at the end', () => {
    const t = '| a | b |\n| --- | --- |\n| c | d |';
    expect(run(t.replace('| a', '| ¦a'), (s) => moveInTable(s, 1))).toContain('[b]');
    expect(run(t.replace('| b', '| ¦b'), (s) => moveInTable(s, 1))).toContain('[c]'); // skips the --- row
    const last = run(t.replace('| d', '| ¦d'), (s) => moveInTable(s, 1))!;
    expect(last.split('\n').length).toBe(4);
  });
  it('moves back with Shift+Tab', () => {
    const t = '| a | b |\n| --- | --- |\n| c | d |';
    expect(run(t.replace('| d', '| ¦d'), (s) => moveInTable(s, -1))).toContain('[c]');
    expect(run('plain¦', (s) => moveInTable(s, 1))).toBeNull();
  });
});

describe('activeFormats', () => {
  const at = (m: string) => activeFormats(make(m));
  it('reports inline formatting at the cursor', () => {
    expect(at('a **b|c** d').bold).toBe(true);
    expect(at('a *b|c* d').italic).toBe(true);
    expect(at('a ~~b|c~~ d').strike).toBe(true);
    expect(at('a <u>b|c</u> d').underline).toBe(true);
    expect(at('a `b|c` d').code).toBe(true);
    expect(at('x<sup>2|</sup>').sup).toBe(true);
    expect(at('x<sub>i|</sub>').sub).toBe(true);
    expect(at('a b|c d').bold).toBe(false);
  });
  it('reports color, size, font, block and alignment', () => {
    const a = at('<span style="color:#e55;font-size:20px">x|</span>');
    expect(a.color).toBe('#e55');
    expect(a.size).toBe('20px');
    expect(at('## He|llo <!--center-->')).toMatchObject({ block: 'h2', align: 'center' });
    expect(at('- [ ] t|odo').block).toBe('check');
  });
});

describe('insertBlocks', () => {
  const put = (marked: string, text: string) => { const s = make(marked); return s.update(insertBlocks(s, text)!).state.doc.toString(); };
  it('goes after the line the cursor is on, as its own paragraphs', () => {
    expect(put('Intro|', '![a](x)\n\n![b](y)\n\n')).toBe('Intro\n\n![a](x)\n\n![b](y)\n\n');
  });
  it('does not stack blank lines when the note goes on', () => {
    expect(put('Intro|\n\nMore', '![a](x)\n\n')).toBe('Intro\n\n![a](x)\n\nMore');
  });
  it('goes on an empty line as it is', () => { expect(put('|', '![a](x)\n\n')).toBe('![a](x)\n\n'); });
});

describe('bullet styles, code blocks and dividers', () => {
  it('swaps the marker of a bullet or makes a line into one', () => {
    expect(run('- a|b', (s) => setBullet(s, '*'))).toBe('* a|b');
    expect(run('  - a|b', (s) => setBullet(s, '+'))).toBe('  + a|b');
    expect(run('1. a|b', (s) => setBullet(s, '-'))).toBe('- a|b');
    expect(run('plain|', (s) => setBullet(s, '*'))).toBe('* plain|');
  });
  it('numbers lines and swaps the delimiter', () => {
    expect(run('a|\nb', (s) => setNumbered(s.update({ selection: { anchor: 0, head: s.doc.length } }).state, ')'))).toBe('1) [a\n2) b]');
    expect(run('3. a|b', (s) => setNumbered(s, ')'))).toBe('3) a|b');
    expect(activeFormats(make('12) a|b')).numbered).toBe(')');
  });
  it('leaves checklists alone and reports the marker', () => {
    expect(run('- [ ] a|b', (s) => setBullet(s, '*'))).toBe(null);
    expect(activeFormats(make('* a|b')).bullet).toBe('*');
    expect(activeFormats(make('a|b')).bullet).toBe(null);
  });
  it('inserts a code block with the cursor inside, and a divider', () => {
    const spec = insertCodeBlock(make('text|')) as { changes: { insert: string; from: number }; selection: { anchor: number } };
    expect(spec.changes.insert).toBe('\n\n```\n\n```\n\n');
    expect(spec.selection.anchor).toBe(4 + 2 + 4);
    expect((insertDivider(make('text|')) as { changes: { insert: string } }).changes.insert).toBe('\n\n---\n\n');
  });
});

describe('tab on ordinary lines', () => {
  it('indents with two em spaces and takes them back', () => {
    expect(run('|', (s) => indentText(s, 1))).toBe('\u2003\u2003|');
    expect(run('a|b', (s) => indentText(s, 1))).toBe('\u2003\u2003a|b');
    expect(run('\u2003\u2003a|b', (s) => indentText(s, -1))).toBe('a|b');
    expect(run('a|b', (s) => indentText(s, -1))).toBe(null);
  });
  it('leaves code blocks to the normal indent', () => {
    expect(run('```\nco|de\n```', (s) => indentText(s, 1))).toBe(null);
  });
});
