import { hasNextSnippetField, snippet } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SNIPPETS } from './defaultSnippets';
import { compileSnippets, enlargeChanges, handleExitMatrix, handleNewRow, handleTab, handleTabBack, handleTyped, type Action } from './input';
import type { Snippet } from './snippets';

const COMPILED = compileSnippets(DEFAULT_SNIPPETS);

/** A document with "|" for the cursor (or "[…]" for a selection) becomes an editor state. */
function stateOf(marked: string): EditorState {
  const sel = marked.match(/\[(.*?)\]/s);
  if (sel && !marked.includes('|')) {
    const from = marked.indexOf('[');
    const doc = marked.replace('[', '').replace(']', '');
    return EditorState.create({ doc, selection: { anchor: from, head: from + sel[1].length } });
  }
  const at = marked.indexOf('|');
  return EditorState.create({ doc: marked.replace('|', ''), selection: { anchor: at } });
}
const show = (s: EditorState) => {
  const { from, to } = s.selection.main;
  const d = s.doc.toString();
  return from === to ? d.slice(0, from) + '|' + d.slice(from) : d.slice(0, from) + '[' + d.slice(from, to) + ']' + d.slice(to);
};

/** What the editor ends up showing after an action. */
function apply(state: EditorState, a: Action): EditorState {
  if (a.kind === 'edit') return state.update({ changes: a.changes, selection: { anchor: a.cursor } }).state;
  let s = state;
  const editor = { get state() { return s; }, dispatch: (tr: any) => { s = tr.state; } } as any;
  snippet(a.template)(editor, null, a.from, a.to);
  return s;
}

/** Like type(), but gives back the editor state so more can be done with it. */
function typeState(marked: string, chars: string, snippets = COMPILED): EditorState {
  let s = stateOf(marked);
  for (const ch of chars) {
    const { from, to } = s.selection.main;
    const a = handleTyped(s, from, to, ch, snippets);
    s = a ? apply(s, a) : s.update({ changes: { from, to, insert: ch }, selection: { anchor: from + ch.length } }).state;
  }
  return s;
}

/** Types characters one at a time, the way the editor does: a snippet or rule if one applies, otherwise a plain insert. */
function type(marked: string, chars: string, snippets = COMPILED): string {
  let s = stateOf(marked);
  for (const ch of chars) {
    const { from, to } = s.selection.main;
    const a = handleTyped(s, from, to, ch, snippets);
    s = a ? apply(s, a) : s.update({ changes: { from, to, insert: ch }, selection: { anchor: from + ch.length } }).state;
  }
  return show(s);
}
const tab = (marked: string, snippets = COMPILED) => { const s = stateOf(marked); const a = handleTab(s, snippets); return a ? show(apply(s, a)) : null; };

describe('typing in math: snippets', () => {
  it('expands snippets as you type', () => {
    expect(type('$|$', '@a')).toBe('$\\alpha|$');
    expect(type('$|$', 'sq')).toBe('$\\sqrt{ | }$');
    expect(type('$x|$', 'sr')).toBe('$x^{2}|$');
    expect(type('$|$', 'ee')).toBe('$e^{ | }$');
    expect(type('$|$', '...')).toBe('$\\dots|$');
    expect(type('$|$', '->')).toBe('$\\to|$');
  });
  it('puts the cursor in the first blank', () => {
    expect(type('$|$', '//')).toBe('$\\frac{|}{}$');
    expect(type('$|$', 'sum')).toBe('$\\sum|$'); // the blanks come with Tab
  });
  it('turns a letter and digit into a subscript', () => {
    expect(type('$|$', 'x1')).toBe('$x_{1}|$');
    expect(type('$|$', 'x12')).toBe('$x_{1}2|$');
    expect(type('$|$', 'ab1')).toBe('$ab_{1}|$');
  });
  it('decorates the letter just typed', () => {
    expect(type('$|$', 'xhat')).toBe('$\\hat{x}|$');
    expect(type('$|$', 'vbar')).toBe('$\\bar{v}|$');
    expect(type('$|$', 'xddot')).toBe('$\\ddot{x}|$');
    expect(type('$|$', 'x,.')).toBe('$\\mathbf{x}|$');
  });
  it('turns function names into commands', () => {
    expect(type('$|$', 'sin')).toBe('$\\sin|$');
    expect(type('$|$', 'arcsin')).toBe('$\\arcsin|$');
    expect(type('$|$', 'x+sin')).toBe('$x+\\sin|$');
    expect(type('$|$', 'sinh')).toBe('$\\sinh|$'); // \sin then h
  });
  it('works at the start of a line in display math too', () => {
    expect(type('$$\n|\n$$', 'sin')).toBe('$$\n\\sin|\n$$');
    expect(type('$$\n|\n$$', 'cos')).toBe('$$\n\\cos|\n$$');
  });
  it('lets you type a command by hand without expanding it', () => {
    expect(type('$|$', '\\frac')).toBe('$\\frac|$');
    expect(type('$|$', 'sin')).toBe('$\\sin|$'); // without the backslash it is still a snippet
  });
  it('sets up matrices with blanks to jump between', () => {
    expect(type('$|$', 'pmat')).toBe('$\\begin{pmatrix}|\\end{pmatrix}$');
    expect(type('$$\n|\n$$', 'pmat')).toBe('$$\n\\begin{pmatrix}\n|\n\\end{pmatrix}\n$$');
  });
  it('works in display math too', () => {
    expect(type('$$\n|\n$$', '@b')).toBe('$$\n\\beta|\n$$');
  });
});

describe('literal braces in replacements', () => {
  it('keeps the backslash of \\{ and \\} when the snippet has blanks', () => {
    expect(type('$|$', 'lr{')).toBe('$\\left\\{ | \\right\\} $');
    expect(type('$|$', 'set')).toBe('$\\{ | \\}$');
  });
});

describe('typing in math: not where it should not', () => {
  it('math snippets stay out of plain text', () => {
    expect(type('hello |', 'sq')).toBe('hello sq|');
    expect(type('a @a b|', '@a')).toBe('a @a b@a|');
    expect(type('|', '//')).toBe('//|');
  });
  it('and out of \\text{…} inside math', () => {
    expect(type('$\\text{ |}$', 'sq')).toBe('$\\text{ sq|}$');
    expect(type('$\\text{if }|$', 'sq')).toBe('$\\text{if }\\sqrt{ | }$'); // after the closing brace, it is math again
  });
  it('and out of code', () => {
    expect(type('`$|$`', 'sq')).toBe('`$sq|$`');
  });
  it('and out of money', () => {
    expect(type('it costs $5 and |', 'sq')).toBe('it costs $5 and sq|');
  });
  it('pasted text is left alone', () => {
    const s = stateOf('$|$');
    expect(handleTyped(s, 1, 1, 'sq', COMPILED)).toBeNull();
    expect(handleTyped(s, 1, 1, '', COMPILED)).toBeNull();
  });
});

describe('typing in text: snippets that start math', () => {
  it('mk opens inline math with the cursor inside', () => {
    expect(type('Energy: |', 'mk')).toBe('Energy: $|$');
  });
  it('dm opens display math', () => {
    expect(type('|', 'dm')).toBe('$$\n|\n$$');
    expect(type('some text |', 'dm')).toBe('some text $$\n|\n$$');
  });
  it('mk does not fire inside math', () => {
    expect(type('$|$', 'mk')).toBe('$mk|$');
  });
});

describe('auto-fractions', () => {
  it('turns what is before a slash into the numerator', () => {
    expect(type('$|$', '1/')).toBe('$\\frac{1}{|}$');
    expect(type('$|$', 'x^2/')).toBe('$\\frac{x^2}{|}$');
    expect(type('$|$', '(a+b)/')).toBe('$\\frac{a+b}{|}$');
    expect(type('$|$', '\\alpha/')).toBe('$\\frac{\\alpha}{|}$');
    expect(type('$|$', 'x+1/')).toBe('$x+\\frac{1}{|}$');
  });
  it('does not take over for a slash after a space or at the start', () => {
    expect(type('$|$', 'a /')).toBe('$a /|$');
    expect(type('$|$', '/')).toBe('$/|$');
  });
  it('two slashes with nothing before them still give the empty fraction', () => {
    expect(type('$|$', '//')).toBe('$\\frac{|}{}$');
  });
  it('is not used in plain text or \\text{}', () => {
    expect(type('1|', '/')).toBe('1/|');
    expect(type('$\\text{1|}$', '/')).toBe('$\\text{1/|}$');
  });
});

describe('growing brackets', () => {
  /** Like type(), but brackets are re-checked after every snippet or fraction, as the editor does. */
  function typeGrowing(marked: string, chars: string): string {
    let s = stateOf(marked);
    for (const ch of chars) {
      const { from, to } = s.selection.main;
      const a = handleTyped(s, from, to, ch, COMPILED);
      s = a ? apply(s, a) : s.update({ changes: { from, to, insert: ch }, selection: { anchor: from + ch.length } }).state;
      if (a?.enlarge) { const changes = enlargeChanges(s); if (changes.length) s = s.update({ changes }).state; }
    }
    return show(s);
  }
  it('grows the brackets around a fraction that was just made', () => {
    expect(typeGrowing('$(|)$', '//')).toBe('$\\left( \\frac{|}{} \\right)$');
    expect(typeGrowing('$(|)$', '1/')).toBe('$\\left( \\frac{1}{|} \\right)$');
  });
  it('and around a sum or an integral typed into them', () => {
    expect(typeGrowing('$[|]$', 'sum')).toBe('$\\left[ \\sum| \\right]$');
  });
  it('leaves ordinary brackets alone', () => {
    expect(typeGrowing('$(|)$', 'a+b')).toBe('$(a+b|)$');
  });
  it('typing the closing bracket steps over the one that was paired for you', () => {
    expect(type('$(\\frac{a}{b}|)$', ')')).toBe('$(\\frac{a}{b})|$');
    expect(type('$|$', '(a+b)')).toBe('$(a+b)|$');
    expect(type('$|$', '[x]')).toBe('$[x]|$');
  });
  it('opening brackets come in pairs inside math only', () => {
    expect(type('$|$', '(')).toBe('$(|)$');
    expect(type('$|$', '{')).toBe('${|}$');
    expect(type('text |', '(')).toBe('text (|');
  });
  it('enlargeChanges is empty when nothing is tall', () => {
    expect(enlargeChanges(stateOf('$(a+b|)$'))).toEqual([]);
    expect(enlargeChanges(stateOf('plain (\\frac{a}{b}|)'))).toEqual([]);
  });
});

describe('auto-fraction details', () => {
  it('a selection becomes the numerator', () => {
    expect(type('$[a+b]$', '/')).toBe('$\\frac{a+b}{|}$');
  });
  it('a comma does not end the numerator, a space after a Greek letter does not either', () => {
    expect(type('$|$', 'a,b/')).toBe('$\\frac{a,b}{|}$');
    expect(type('$|$', '\\alpha b/')).toBe('$\\frac{\\alpha b}{|}$');
  });
  it('empty brackets leave the numerator for you to fill in', () => {
    expect(type('$|$', '()/')).toBe('$\\frac{|}{}$');
  });
  it('is not used inside an exponent', () => {
    expect(type('$x^{2|}$', '/')).toBe('$x^{2/|}$');
  });
});

describe('wrapping a selection', () => {
  it('wraps selected math', () => {
    expect(type('$[x+y]$', 'S')).toBe('$\\sqrt{ x+y }|$');
    expect(type('$[x+y]$', 'U')).toBe('$\\underbrace{ x+y }_{ | }$');
  });
  it('leaves other typing over a selection alone', () => {
    expect(type('$[x+y]$', 'q')).toBe('$q|$');
  });
});

describe('Tab', () => {
  it('jumps out of the current group', () => {
    expect(tab('$\\frac{a|}{b}$')).toBe('$\\frac{a}|{b}$');
    expect(tab('$f(x|) + 1$')).toBe('$f(x)| + 1$');
  });
  it('leaves the math when there is nothing to jump out of', () => {
    expect(tab('$x + y|$')).toBe('$x + y$|');
    expect(tab('$$\nx|\n$$')).toBe('$$\nx\n$$\n|'); // a new line after the equation
    expect(tab('$$\nx|\n$$\n\nnext')).toBe('$$\nx\n$$\n|\nnext');
    expect(tab('$$\nx|\n$$\nnext')).toBe('$$\nx\n$$\n|next');
  });
  it('separates cells in a matrix', () => {
    expect(tab('$\\begin{pmatrix} 1|\n\\end{pmatrix}$')).toBe('$\\begin{pmatrix} 1 & |\n\\end{pmatrix}$');
    expect(tab('$$\\begin{align} a|\\end{align}$$')).toBe('$$\\begin{align} a & |\\end{align}$$');
  });
  it('only leaves the equation from its end', () => {
    expect(tab('$x| + y$')).toBeNull();
  });
  it('is left to the editor outside math', () => {
    expect(tab('plain text|')).toBeNull();
    expect(tab('$\\text{a|}$')).toBeNull();
  });
  it('does nothing special with a selection', () => {
    expect(tab('$[x]$')).toBeNull();
  });
  it('expands snippets that wait for Tab', () => {
    const waiting: Snippet[] = [{ id: 't', trigger: 'qq', replacement: '\\quad $0', mode: 'math', auto: false, word: false, regex: false, visual: false, enabled: true }];
    const c = compileSnippets(waiting);
    expect(type('$|$', 'qq', c)).toBe('$qq|$'); // typing alone does nothing
    expect(tab('$qq|$', c)).toBe('$\\quad |$');
  });
});

describe('matrices after the snippet', () => {
  it('leaves no snippet blanks to jump to, so Tab separates cells', () => {
    const s = typeState('$$\n|\n$$', 'pmat1');
    expect(show(s)).toBe('$$\n\\begin{pmatrix}\n1|\n\\end{pmatrix}\n$$');
    expect(hasNextSnippetField(s)).toBe(false); // the editor's own Tab is not taken
    const a = handleTab(s, COMPILED)!;
    expect(show(apply(s, a))).toBe('$$\n\\begin{pmatrix}\n1 & |\n\\end{pmatrix}\n$$');
  });
  it('works the same in a cases or align block', () => {
    expect(hasNextSnippetField(typeState('$$\n|\n$$', 'cases'))).toBe(false);
    expect(hasNextSnippetField(typeState('$$\n|\n$$', 'align'))).toBe(false);
  });
  it('a fraction still has blanks to jump through with Tab', () => {
    expect(hasNextSnippetField(typeState('$|$', '//'))).toBe(true);
  });
  it('outside a matrix, Tab is left to the snippet blanks', () => {
    const s = typeState('$|$', '//1');
    expect(handleTab(s, COMPILED, true)).toBeNull();
    expect(handleTab(s, COMPILED, false)).not.toBeNull(); // with no snippet running it would jump out of the group
  });
  it('Tab-triggered snippets open their blanks with default text', () => {
    const s = typeState('$|$', '\\sum');
    const a = handleTab(s, COMPILED)!;
    expect(show(apply(s, a))).toContain('\\sum_{');
    expect(show(apply(s, a))).toContain('=1}^{N}');
  });
});

describe('Enter in a matrix', () => {
  const row = (marked: string) => { const s = stateOf(marked); const a = handleNewRow(s); return a ? show(apply(s, a)) : null; };
  it('starts a new row, on a new line when the matrix spans lines', () => {
    expect(row('$$\n\\begin{pmatrix}\n1 & 2|\n\\end{pmatrix}\n$$')).toBe('$$\n\\begin{pmatrix}\n1 & 2 \\\\\n|\n\\end{pmatrix}\n$$');
    expect(row('$\\begin{pmatrix} 1 & 2|\\end{pmatrix}$')).toBe('$\\begin{pmatrix} 1 & 2 \\\\  |\\end{pmatrix}$');
  });
  it('keeps the leading cells of an alignment row', () => {
    expect(row('$$\n\\begin{align}\n& a = b|\n\\end{align}\n$$')).toBe('$$\n\\begin{align}\n& a = b \\\\\n& |\n\\end{align}\n$$');
  });
  it('does nothing elsewhere', () => {
    expect(row('$x|$')).toBeNull();
    expect(row('plain|')).toBeNull();
  });
});

describe('Shift+Enter in a matrix', () => {
  const out = (marked: string) => { const s = stateOf(marked); const a = handleExitMatrix(s); return a ? show(apply(s, a)) : null; };
  it('leaves a one-line matrix', () => {
    expect(out('$\\begin{pmatrix} 1 & 2|\\end{pmatrix} + x$')).toBe('$\\begin{pmatrix} 1 & 2\\end{pmatrix}| + x$');
  });
  it('goes to the end of the next line, or after \\end{…} when it is there', () => {
    expect(out('$$\n\\begin{pmatrix}\n1 & 2|\n\\end{pmatrix}\n$$')).toBe('$$\n\\begin{pmatrix}\n1 & 2\n\\end{pmatrix}|\n$$');
    expect(out('$$\n\\begin{pmatrix}\n1 & 2|\n3 & 4\n\\end{pmatrix}\n$$')).toBe('$$\n\\begin{pmatrix}\n1 & 2\n3 & 4|\n\\end{pmatrix}\n$$');
  });
  it('does nothing elsewhere', () => {
    expect(out('$x|$')).toBeNull();
  });
});

describe('Tab inside a matrix', () => {
  it('first leaves a bracket that closes on this line, then separates cells', () => {
    const s = stateOf('$$\n\\begin{pmatrix}\nf(1|) & 2\n\\end{pmatrix}\n$$');
    expect(show(apply(s, handleTab(s, COMPILED)!))).toContain('f(1)| & 2');
  });
});

describe('Shift+Tab', () => {
  const back = (marked: string) => { const s = stateOf(marked); const a = handleTabBack(s); return a ? show(apply(s, a)) : null; };
  it('goes back to the previous opening bracket', () => {
    expect(back('$f(x + y|)$')).toBe('$f|(x + y)$');
    expect(back('$\\frac{a|}{b}$')).toBe('$\\frac|{a}{b}$');
  });
  it('leaves the front of the equation', () => {
    expect(back('$|x$')).toBe('|$x$');
  });
  it('does nothing in text', () => {
    expect(back('plain|')).toBeNull();
  });
});
