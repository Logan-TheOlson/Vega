/**
 * Small text rules used while typing math: auto-fractions, growing brackets, and where Tab goes.
 * All of them work on plain strings, so they are easy to test.
 * The behaviour follows Obsidian Latex Suite (MIT; see THIRD_PARTY_NOTICES.md).
 */

const OPENERS = '([{';
const CLOSERS = ')]}';

/** What ends a numerator when it is not inside brackets (a space, an opening bracket, + - =, a tab or newline). */
const NUMERATOR_BREAKS = ' $([{\n+-=\t';
const GREEK =
  'alpha|beta|gamma|Gamma|delta|Delta|epsilon|varepsilon|zeta|eta|theta|Theta|iota|kappa|lambda|Lambda|mu|nu|omicron|xi|Xi|pi|Pi|rho|sigma|Sigma|tau|upsilon|Upsilon|varphi|phi|Phi|chi|psi|Psi|omega|Omega';
const GREEK_THEN_SPACE = new RegExp(`(${GREEK}) (?=[^ ])`, 'g');

type Token = { text: string; start: number; end: number };

/** Splits LaTeX into commands (\alpha, \{) and single characters, leaving out whitespace. */
function tokenize(s: string): Token[] {
  return [...s.matchAll(/\\[a-zA-Z]+|\\[^a-zA-Z]|\S/gs)].map((m) => ({ text: m[0], start: m.index!, end: m.index! + m[0].length }));
}

/** Peels one pair of surrounding brackets off a numerator like "(a+b)" or "\left(a+b\right)". */
function stripOuterBrackets(s: string): string {
  const left = s.match(/^\\left\(\s*/);
  if (left && /\s*\\right\)$/.test(s)) return s.slice(left[0].length).replace(/\s*\\right\)$/, '');
  if (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')' && --depth === 0 && i < s.length - 1) return s; // the first "(" closed early: "(a)(b)"
    }
    return s.slice(1, -1);
  }
  return s;
}

/** The index of the opening bracket matching the closing one at `at`, or null. Only brackets of that kind are counted. */
function matchingOpen(s: string, at: number): number | null {
  const close = s[at];
  const open = OPENERS[CLOSERS.indexOf(close)];
  let depth = 0;
  for (let i = at; i >= 0; i--) {
    if (s[i] === close) depth++;
    else if (s[i] === open && --depth === 0) return i;
  }
  return null;
}

/** Are we inside a group where a fraction makes no sense: an exponent ^{ … } or a unit \pu{ … }? */
export function inNoFractionGroup(before: string): boolean {
  const stack: boolean[] = [];
  for (let i = 0; i < before.length; i++) {
    const c = before[i];
    if (c === '\\') { i++; continue; }
    if (c === '{') stack.push(before[i - 1] === '^' || /\\pu\s*$/.test(before.slice(0, i)));
    else if (c === '}') stack.pop();
  }
  return stack.some(Boolean);
}

/** Turns text into something a CodeMirror snippet template shows literally. */
export const templateSafe = (s: string) => s.replace(/\\([{}\\])/g, '\\\\$1').replace(/([$#])\{/g, '$1\\{');

/**
 * Typing "/" after a numerator turns it into a fraction. `before` is the math typed so far, up to the slash.
 * (a+b)/ gives the numerator a+b; x^{2}/ gives x^{2}; 1+2/ gives just 2; \alpha b/ gives \alpha b.
 */
export function autoFraction(before: string): { start: number; numerator: string } | null {
  if (inNoFractionGroup(before)) return null;
  // A space after a Greek letter does not end the numerator: hide it while looking for the start.
  const line = before.replace(GREEK_THEN_SPACE, '$1#');
  let start = 0;
  for (let i = line.length - 1; i >= 0; i--) {
    const c = line[i];
    if (CLOSERS.includes(c)) {
      const open = matchingOpen(line, i);
      if (open === null) return null;
      i = open; // skip the whole bracketed part
    }
    if (NUMERATOR_BREAKS.includes(c)) { start = i + 1; break; }
  }
  const raw = before.slice(start);
  if (!raw || raw === '\\') return null;
  return { start, numerator: stripOuterBrackets(raw) };
}

/** The fraction as a snippet template: the cursor goes to the denominator, then after the fraction. */
export function fractionTemplate(numerator: string): string {
  return numerator === '' ? '\\frac{${1}}{${2}}${3}' : `\\frac{${templateSafe(numerator)}}{\${1}}\${2}`;
}

// ---------- brackets that grow ----------

const BRACKET_PAIRS: Record<string, string> = {
  '(': ')', '[': ']', '\\{': '\\}', '\\lbrack': '\\rbrack', '\\lbrace': '\\rbrace', '\\langle': '\\rangle',
  '\\lvert': '\\rvert', '\\lVert': '\\rVert', '\\lfloor': '\\rfloor', '\\lceil': '\\rceil', '\\ulcorner': '\\urcorner'
};
const CLOSING_BRACKETS = new Set(Object.values(BRACKET_PAIRS));
const LEFT_COMMANDS = new Set(['\\left', '\\bigl', '\\Bigl', '\\biggl', '\\Biggl']);
const RIGHT_COMMANDS = new Set(['\\right', '\\bigr', '\\Bigr', '\\biggr', '\\Biggr']);
const SIZE_COMMANDS = new Set([...LEFT_COMMANDS, ...RIGHT_COMMANDS, '\\big', '\\Big', '\\bigg', '\\Bigg']);
/** A bracket pair only grows if there is something tall inside. */
const TALL = /\\(?:sum|int|frac|prod|bigcup|bigcap)/;

export type TextEdit = { from: number; to: number; insert: string };

/**
 * Every pair of brackets in this math whose contents are tall (a fraction, a sum, an integral…) and that
 * are not sized already: ( … ) becomes \left( … \right). Positions are in `math`.
 */
export function enlargeBrackets(math: string): TextEdit[] {
  type Open = { text: string; from: number; to: number; sized: boolean };
  const stack: (Open | 'brace')[] = [];
  const edits: TextEdit[] = [];
  let sizedNext = false;
  for (const t of tokenize(math)) {
    if (SIZE_COMMANDS.has(t.text)) { sizedNext = true; continue; }
    const sized = sizedNext;
    sizedNext = false;
    if (t.text === '{') { stack.push('brace'); continue; }
    if (t.text === '}') {
      while (stack.length && stack.pop() !== 'brace') { /* brackets left open inside the group are dropped */ }
      continue;
    }
    if (t.text in BRACKET_PAIRS) { stack.push({ text: t.text, from: t.start, to: t.end, sized }); continue; }
    if (CLOSING_BRACKETS.has(t.text)) {
      // the innermost bracket in this group that this one closes
      let k = stack.length - 1;
      while (k >= 0 && stack[k] !== 'brace' && BRACKET_PAIRS[(stack[k] as Open).text] !== t.text) k--;
      const open = k >= 0 && stack[k] !== 'brace' ? (stack[k] as Open) : null;
      if (!open) continue;
      stack.length = k;
      if (open.sized || sized || !TALL.test(math.slice(open.to, t.start))) continue;
      edits.push({ from: open.from, to: open.to, insert: `\\left${open.text} ` });
      edits.push({ from: t.start, to: t.end, insert: ` \\right${t.text}` });
    }
  }
  return edits.sort((a, b) => a.from - b.from);
}

// ---------- Tab ----------

/** Brackets Tab jumps over. */
const TABOUT_CLOSERS = new Set([')', ']', '\\rbrack', '\\}', '\\rbrace', '\\rangle', '\\rvert', '\\rVert', '\\rfloor', '\\rceil', '\\urcorner', '}']);
const DELIMITERS = new Set([
  '(', ')', '[', ']', '\\lbrack', '\\rbrack', '\\{', '\\}', '\\lbrace', '\\rbrace', '<', '>', '\\langle', '\\rangle', '\\lt', '\\gt',
  '|', '\\vert', '\\lvert', '\\rvert', '\\|', '\\Vert', '\\lVert', '\\rVert', '\\lfloor', '\\rfloor', '\\lceil', '\\rceil',
  '\\ulcorner', '\\urcorner', '/', '\\\\', '\\backslash', '\\uparrow', '\\downarrow', '\\Uparrow', '\\Downarrow', '.'
]);

/**
 * Where Tab takes the cursor out of the current group: just after the next closing bracket (including the one
 * after \right). `after` is the math from the cursor to its end. Returns how far to move, or null if there is none.
 */
export function tabOut(after: string): number | null {
  const tokens = tokenize(after);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const prev = tokens[i - 1];
    if (prev && RIGHT_COMMANDS.has(prev.text) && DELIMITERS.has(t.text)) return t.end;
    if (prev && LEFT_COMMANDS.has(prev.text) && DELIMITERS.has(t.text)) continue; // an opening one
    if (TABOUT_CLOSERS.has(t.text)) return t.end;
  }
  return null;
}

/**
 * Used inside matrices: a closing bracket that has no opening one in this text (the rest of the line) ends the
 * group the cursor is in. Returns how far to move, or null.
 */
export function tabOutByBrackets(after: string): number | null {
  const closers = new Set([')', ']', '\\rbrack', '\\rbrace', '\\rangle', '\\rvert', '\\rVert', '\\rfloor', '\\rceil', '\\urcorner', '}']);
  const openers = new Set(['(', '[', '{', '\\lbrack', '\\lbrace', '\\langle', '\\lvert', '\\lVert', '\\lfloor', '\\lceil', '\\ulcorner']);
  let depth = 0;
  for (const t of tokenize(after)) {
    if (closers.has(t.text)) { if (depth === 0) return t.end; depth--; }
    else if (openers.has(t.text)) depth++;
  }
  return null;
}

/** Shift+Tab: the start of the previous opening bracket (or of the \left in front of it), or null. */
export function tabBack(before: string): number | null {
  const openers = new Set(['(', '[', '{', '<', ...Object.keys(BRACKET_PAIRS)]);
  const tokens = tokenize(before);
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    if (LEFT_COMMANDS.has(t.text)) return t.start;
    if (openers.has(t.text)) return tokens[i - 1] && LEFT_COMMANDS.has(tokens[i - 1].text) ? tokens[i - 1].start : t.start;
  }
  return null;
}

// ---------- matrices ----------

/** Environments in which Tab separates cells and Enter starts a new row. */
export const TABLE_ENVIRONMENTS = new Set([
  'matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix', 'smallmatrix', 'array', 'cases',
  'align', 'align*', 'aligned', 'alignat', 'gather', 'gathered', 'split', 'eqnarray'
]);

export const inTable = (envs: string[]): boolean => envs.length > 0 && TABLE_ENVIRONMENTS.has(envs[envs.length - 1]);

/** The \begin…\end environment the cursor (at `pos` in `math`) is in: its name and where it starts and ends (`to` is null if it is not closed). */
export function enclosingEnvironment(math: string, pos: number): { name: string; from: number; to: number | null } | null {
  const open: { name: string; from: number }[] = [];
  const found: { name: string; from: number; to: number | null }[] = [];
  for (const m of math.matchAll(/\\(begin|end)\{([a-zA-Z*]+)\}/g)) {
    if (m[1] === 'begin') { open.push({ name: m[2], from: m.index! }); continue; }
    const k = open.map((o) => o.name).lastIndexOf(m[2]);
    if (k < 0) continue;
    found.push({ ...open[k], to: m.index! + m[0].length });
    open.length = k;
  }
  found.push(...open.map((o) => ({ ...o, to: null })));
  const around = found.filter((e) => e.from < pos && (e.to === null || e.to > pos));
  return around.sort((a, b) => b.from - a.from)[0] ?? null;
}
