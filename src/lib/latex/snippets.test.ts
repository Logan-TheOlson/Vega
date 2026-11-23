import katex from 'katex';
import 'katex/contrib/mhchem';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SNIPPETS } from './defaultSnippets';
import { withVariables } from './snippetVariables';
import { allowsWhere, compileSnippets, expand, findSnippet, findVisualSnippet, snippetProblem, type Snippet } from './snippets';

const snip = (trigger: string, replacement: string, extra: Partial<Snippet> = {}): Snippet => ({
  id: trigger, trigger, replacement, mode: 'math', auto: true, word: false, regex: false, visual: false, enabled: true, ...extra
});
const find = (snips: Snippet[], before: string, where: 'inline' | 'display' | 'text' = 'inline', auto = true) =>
  findSnippet(compileSnippets(snips), before, where, auto);

describe('findSnippet', () => {
  it('matches a trigger at the end of the text typed so far', () => {
    expect(find([snip('sq', '\\sqrt{}')], 'x + sq')?.snippet.trigger).toBe('sq');
    expect(find([snip('sq', '\\sqrt{}')], 'x + sqx')).toBeNull();
    expect(find([snip('sq', '\\sqrt{}')], 'x + s')).toBeNull();
  });
  it('reports where the trigger starts', () => {
    expect(find([snip('sq', 'x')], 'ab sq')?.start).toBe(3);
  });
  it('prefers the longer trigger', () => {
    const m = find([snip('dot', 'a'), snip('ddot', 'b')], 'xddot');
    expect(m?.snippet.trigger).toBe('ddot');
  });
  it('on a tie, a plain trigger beats a pattern, so your own snippet wins', () => {
    const pattern = snip('([A-Za-z])bar', '\\overline{[[0]]}', { regex: true });
    const mine = snip('hbar', '\\hbar');
    expect(find([pattern, mine], 'hbar')?.snippet.trigger).toBe('hbar');
    expect(find([mine, pattern], 'hbar')?.snippet.trigger).toBe('hbar'); // whatever the order
    expect(find([pattern, mine], 'xbar')?.snippet.trigger).toBe('([A-Za-z])bar'); // others still use the pattern
  });
  it('a pattern that matched more text wins over a short plain trigger', () => {
    const pattern = snip('(?<![A-Za-z])([A-Za-z])dot', '\\dot{[[0]]}', { regex: true });
    expect(find([snip('dot', 'a'), pattern], 'xdot')?.snippet.trigger).toBe('(?<![A-Za-z])([A-Za-z])dot');
  });
  it('ignores disabled snippets and ones with a broken pattern', () => {
    expect(find([snip('sq', 'x', { enabled: false })], 'sq')).toBeNull();
    expect(find([snip('(', 'x', { regex: true })], '(')).toBeNull();
    expect(find([snip('(', 'x', { regex: true }), snip('sq', 'y')], 'sq')?.snippet.trigger).toBe('sq'); // the good one still works
  });
  it('waits for Tab when a snippet is not automatic', () => {
    const s = [snip('sq', 'x', { auto: false })];
    expect(find(s, 'sq', 'inline', true)).toBeNull();
    expect(find(s, 'sq', 'inline', false)?.snippet.trigger).toBe('sq');
  });
  it('visual snippets never match by typing', () => {
    expect(find([snip('U', 'x', { visual: true })], 'U')).toBeNull();
  });
});

describe('findSnippet: where it works', () => {
  it('knows the modes', () => {
    expect(allowsWhere('math', 'inline')).toBe(true);
    expect(allowsWhere('math', 'display')).toBe(true);
    expect(allowsWhere('math', 'text')).toBe(false);
    expect(allowsWhere('inline', 'display')).toBe(false);
    expect(allowsWhere('display', 'display')).toBe(true);
    expect(allowsWhere('text', 'inline')).toBe(false);
    expect(allowsWhere('text', 'text')).toBe(true);
    expect(allowsWhere('any', 'text')).toBe(true);
  });
  it('a math snippet does not fire in text', () => {
    expect(find([snip('sq', 'x')], 'sq', 'text')).toBeNull();
    expect(find([snip('sq', 'x')], 'sq', 'display')).not.toBeNull();
  });
  it('a text snippet fires only in text', () => {
    const s = [snip('mk', '$$0$', { mode: 'text' })];
    expect(find(s, 'mk', 'text')).not.toBeNull();
    expect(find(s, 'mk', 'inline')).toBeNull();
  });
  it('an inline-only or display-only snippet respects that', () => {
    expect(find([snip('x1', 'a', { mode: 'inline' })], 'x1', 'display')).toBeNull();
    expect(find([snip('x1', 'a', { mode: 'display' })], 'x1', 'inline')).toBeNull();
    expect(find([snip('x1', 'a', { mode: 'display' })], 'x1', 'display')).not.toBeNull();
  });
});

describe('findSnippet: word boundaries and commands', () => {
  it('the word option refuses to fire in the middle of a word', () => {
    const s = [snip('sin', '\\sin', { word: true })];
    expect(find(s, 'x + sin')).not.toBeNull();
    expect(find(s, 'arcsin')).toBeNull();
    expect(find(s, 'x2sin')).toBeNull(); // a digit is part of the word too
    expect(find(s, '(sin')).not.toBeNull();
  });
  it('without the word option it can fire after letters (xsr -> x^2)', () => {
    expect(find([snip('sr', '^{2}')], 'xsr')).not.toBeNull();
  });
  it('a letter trigger right after a backslash is a command, not a snippet', () => {
    expect(find([snip('sin', 'x')], '\\sin')).toBeNull();
    expect(find([snip('sq', 'x')], '\\sq')).toBeNull();
  });
  it('symbol triggers are not affected by a backslash before them', () => {
    expect(find([snip('//', 'x')], '\\//')).not.toBeNull();
  });
});

describe('findSnippet: regular expressions', () => {
  it('captures groups', () => {
    const m = find([snip('([A-Za-z])hat', '\\hat{[[0]]}', { regex: true })], 'a + xhat');
    expect(m?.groups).toEqual(['x']);
    expect(m?.start).toBe(4);
  });
  it('is anchored to the end of what was typed', () => {
    expect(find([snip('([A-Za-z])hat', 'x', { regex: true })], 'xhat + 1')).toBeNull();
  });
  it('supports lookbehind to avoid spurious matches', () => {
    const s = [snip('(?<![A-Za-z\\\\])([A-Za-z])(\\d)', '[[0]]_{[[1]]}', { regex: true })];
    expect(find(s, 'x1')?.groups).toEqual(['x', '1']);
    expect(find(s, 'ax1')).toBeNull(); // glued to a longer word
    expect(find(s, '\\pi2')).toBeNull(); // part of a command
  });
});

describe('findVisualSnippet', () => {
  it('finds a wrap-the-selection snippet by the typed character', () => {
    const c = compileSnippets([snip('U', 'x', { visual: true }), snip('S', 'y', { visual: true, mode: 'text' })]);
    expect(findVisualSnippet(c, 'U', 'inline')?.trigger).toBe('U');
    expect(findVisualSnippet(c, 'S', 'inline')).toBeNull(); // wrong mode
    expect(findVisualSnippet(c, 'S', 'text')?.trigger).toBe('S');
    expect(findVisualSnippet(c, 'Q', 'inline')).toBeNull();
  });
});

describe('expand', () => {
  it('turns tab stops into editor fields, counting from 1', () => {
    const e = expand('\\frac{$0}{$1}$2');
    expect(e.template).toBe('\\frac{${1}}{${2}}${3}');
    expect(e.text).toBe('\\frac{}{}');
  });
  it('mirrors a repeated tab stop', () => {
    const e = expand('\\begin{$0}\n$1\n\\end{$0}');
    expect(e.template).toBe('\\begin{${1}}\n${2}\n\\end{${1}}');
  });
  it('has no template when there are no tab stops', () => {
    expect(expand('^{2}')).toEqual({ text: '^{2}', template: null });
  });
  it('fills in captured groups and the selection', () => {
    expect(expand('\\hat{[[0]]}', ['x']).text).toBe('\\hat{x}');
    expect(expand('[[0]]_{[[1]]}', ['x', '2']).text).toBe('x_{2}');
    expect(expand('\\sqrt{${VISUAL}}$0', [], 'a+b')).toEqual({ text: '\\sqrt{a+b}', template: '\\sqrt{a+b}${1}' });
    expect(expand('$${VISUAL}$', [], 'x').text).toBe('$x$');
  });
  it('a missing group is empty', () => {
    expect(expand('a[[3]]b', ['x']).text).toBe('ab');
  });
  it('dollar signs in text that came from the note are not read as tab stops', () => {
    expect(expand('${VISUAL}$0', [], 'cost $1').template).toBe('cost $1${1}');
    expect(expand('[[0]]', ['$2'])).toEqual({ text: '$2', template: null });
  });
  it('the mk snippet keeps its literal dollars', () => {
    const e = expand('$$0$$1');
    expect(e.text).toBe('$$');
    expect(e.template).toBe('$${1}$${2}');
  });
});

describe('snippetProblem', () => {
  it('flags an empty trigger and a bad regular expression', () => {
    expect(snippetProblem({ trigger: '', regex: false, replacement: 'x' })).not.toBeNull();
    expect(snippetProblem({ trigger: '(', regex: true, replacement: 'x' })).toMatch(/regular expression/);
    expect(snippetProblem({ trigger: '(', regex: false, replacement: 'x' })).toBeNull(); // fine as plain text
    expect(snippetProblem({ trigger: 'sq', regex: false, replacement: 'x' })).toBeNull();
  });
});

describe('the default snippet set', () => {
  // Patterns capture different things (a letter, a macro name, a digit), so a snippet passes if some plausible set of captures renders.
  const GROUP_SETS = [['x', 'sin', '2', '3', '4'], ['sin', 'x', '2', '3', '4'], ['pmat', 'x', '2'], ['matrix', 'x', '2'], ['hat', 'x', '2', '3'], ['hat', 'vec', 'x', '2', '3'], ['n'], ['']];
  const renders = (s: Snippet) =>
    GROUP_SETS.some((groups) => {
      // an empty \begin{} is not LaTeX, so the one snippet that leaves the name to you is tried with one filled in
      const tex = expand(s.replacement, groups, 'x+y').text.replace('\\begin{}', '\\begin{matrix}').replace('\\end{}', '\\end{matrix}');
      // `&` and `\\` only make sense inside an alignment, so every snippet is tried inside one.
      try {
        katex.renderToString(`\\begin{aligned}${tex}\\end{aligned}`, { throwOnError: true, strict: false, displayMode: true, trust: true });
        return true;
      } catch { return false; }
    });

  it('is a decent size, with unique ids and no empty triggers', () => {
    expect(DEFAULT_SNIPPETS.length).toBeGreaterThan(200);
    expect(new Set(DEFAULT_SNIPPETS.map((s) => s.id)).size).toBe(DEFAULT_SNIPPETS.length);
    expect(DEFAULT_SNIPPETS.every((s) => s.trigger && s.replacement)).toBe(true);
  });

  it('every pattern is a valid regular expression', () => {
    for (const s of DEFAULT_SNIPPETS.filter((x) => x.regex)) expect(() => new RegExp(`(?:${withVariables(s.trigger)})$`), s.trigger).not.toThrow();
  });

  it('every tab stop numbering starts at 0 and has no gaps', () => {
    for (const s of DEFAULT_SNIPPETS) {
      const nums = [...new Set([...s.replacement.matchAll(/\$(\d+)|\$\{(\d+)/g)].map((m) => Number(m[1] ?? m[2])))].sort((a, b) => a - b);
      expect(nums, s.trigger).toEqual(nums.map((_, i) => i));
    }
  });

  // KaTeX has no \enclose or \cancelto, and the array snippet leaves out its column spec; they still work where MathJax renders.
  const NOT_IN_KATEX = new Set(['long', 'l\\', 'K', 'array']);
  it('every math snippet expands into LaTeX that KaTeX accepts', () => {
    for (const s of DEFAULT_SNIPPETS.filter((x) => x.mode !== 'text' && !NOT_IN_KATEX.has(x.trigger))) expect(renders(s), `${s.trigger} -> ${s.replacement}`).toBe(true);
  });

  it('every automatic snippet can actually be typed: nothing fires early on the way to its last character', () => {
    const compiled = compileSnippets(DEFAULT_SNIPPETS);
    const out = (m: ReturnType<typeof findSnippet>) => m && expand(m.snippet.replacement, m.groups).text;
    const problems: string[] = [];
    // Triggers that start with a backslash are typed after another snippet has made the backslash (\xi, then "i").
    for (const s of DEFAULT_SNIPPETS.filter((x) => x.auto && !x.regex && !x.visual && !x.trigger.startsWith('\\'))) {
      const where = s.mode === 'text' ? 'text' : s.mode === 'display' ? 'display' : 'inline';
      // typed on its own, and (for symbol triggers) after a space as in "a + <trigger>"
      for (const lead of ['$', '$ ']) {
        for (let i = 1; i < s.trigger.length; i++) {
          const early = findSnippet(compiled, lead + s.trigger.slice(0, i), where, true);
          // the plain "in" snippet (\in) fires inside every trigger that begins with "in" or contains it; that is how the set is written
          if (early && early.snippet.trigger !== 'in') problems.push(`"${s.trigger}" is cut off at "${s.trigger.slice(0, i)}" by "${early.snippet.trigger}"`);
        }
        const full = findSnippet(compiled, lead + s.trigger, where, true);
        const want = expand(s.replacement, []).text;
        // another snippet may win, as long as it types the same thing (cdot, via the symbol pattern)
        if (full?.snippet.id !== s.id && !out(full)?.endsWith(want) && !(full && s.priority !== undefined && (full.snippet.priority ?? 0) > s.priority)) {
          problems.push(`"${s.trigger}" typed in full gives "${full?.snippet.trigger}" instead`);
        }
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  });

  it('the shortcuts people reach for work as expected', () => {
    const compiled = compileSnippets(DEFAULT_SNIPPETS);
    const at = (before: string, where: 'inline' | 'display' | 'text' = 'inline') => {
      const m = findSnippet(compiled, before, where, true);
      return m && expand(m.snippet.replacement, m.groups).text;
    };
    expect(at('//')).toBe('\\frac{}{}');
    expect(at('@a')).toBe('\\alpha');
    expect(at('@G')).toBe('\\Gamma');
    expect(at('$x_1 + xsr')).toBe('^{2}');
    expect(at('$ee')).toBe('e^{  }');
    expect(at('$Int')).toBe('$\\int');
    expect(at('$dr')).toBe('_{}');
    expect(at('sq')).toBe('\\sqrt{  }');
    expect(at('$x1')).toBe('x_{1}');
    expect(at('$xhat')).toBe('\\hat{x}');
    expect(at('$xddot')).toBe('\\ddot{x}');
    expect(at('$x,.')).toBe('\\mathbf{x}');
    expect(at('$1 + sin')).toBe('1 + \\sin'.slice(3)); // the pattern keeps the character before it
    expect(at('$arcsin')).toBe('$\\arcsin'.slice(0));
    expect(at('$beta')).toBe('$\\beta');
    expect(at('A->')).toBe('\\to');
    expect(at('<->')).toBe('\\leftrightarrow ');
    expect(at('$exists')).toBe('$\\exists');
    expect(at('$nexists')).toBe('$\\nexists');
    expect(at('mk', 'text')).toBe('$$');
    expect(at('mk', 'inline')).toBeNull(); // not in math
    expect(at('pmat', 'display')).toBe('\\begin{pmatrix}\n\n\\end{pmatrix}');
    expect(at('pmat')).toBe('\\begin{pmatrix}\\end{pmatrix}');
    expect(at('$\\sinx')).toBe('\\sin x');
    expect(at('iden2')).toBe('\\begin{pmatrix}\n1 & 0 \\\\\n0 & 1\n\\end{pmatrix}');
  });

  it('priority decides when two snippets match: ddot beats dot, and the plain dot gives way', () => {
    const compiled = compileSnippets(DEFAULT_SNIPPETS);
    const at = (before: string) => { const m = findSnippet(compiled, before, 'inline', true); return m && expand(m.snippet.replacement, m.groups).text; };
    expect(at('$xddot')).toBe('\\ddot{x}');
  });

  it('tab-triggered snippets leave blanks with defaults', () => {
    const compiled = compileSnippets(DEFAULT_SNIPPETS);
    const m = findSnippet(compiled, '$\\sum', 'inline', false)!;
    expect(expand(m.snippet.replacement, m.groups).template).toBe('\\sum_{${1:i}=${2:1}}^{${3:N}} ${4}');
  });
});
