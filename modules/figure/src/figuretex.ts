import { STYLE_KEYS } from './figure';

/**
 * Formulas in a figure's list, as math. `toTex` makes what is typed in the figure's own way (`x^2/4 - 2`, `sin(pi x)`) into
 * LaTeX to show; `fromLatex` goes the other way, so a formula written in LaTeX (as the snippets write it: `\frac{x^{2}}{4}`)
 * can be drawn. Pure: see `expr.ts` for how formulas are made ready to draw.
 */

// ---- LaTeX to a plain formula ----

/** The text of the `{…}` group starting at `i` (which must be a brace) and where it ends. */
function group(s: string, i: number): [string, number] | null {
  if (s[i] !== '{') return null;
  let depth = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === '{') depth++;
    else if (s[k] === '}' && --depth === 0) return [s.slice(i + 1, k), k + 1];
  }
  return null;
}
const SKIP = /^\\(left|right|displaystyle|,|!|;|:| |quad)/;
const NAMES: Record<string, string> = { arcsin: 'asin', arccos: 'acos', arctan: 'atan', ln: 'log' };

/** LaTeX made into the plain formulas the figure reads: `\frac{x^{2}}{4}` into `((x^(2))/(4))`. */
export function fromLatex(src: string): string {
  let out = '';
  for (let i = 0; i < src.length;) {
    const rest = src.slice(i);
    const skip = SKIP.exec(rest);
    if (skip) { i += skip[0].length; continue; }
    if (rest.startsWith('\\frac')) {
      const a = group(src, i + 5), b = a && group(src, a[1]);
      if (a && b) { out += `((${fromLatex(a[0])})/(${fromLatex(b[0])}))`; i = b[1]; continue; }
    }
    if (rest.startsWith('\\sqrt')) {
      let j = i + 5, root: string | null = null;
      if (src[j] === '[') { const e = src.indexOf(']', j); if (e > 0) { root = src.slice(j + 1, e); j = e + 1; } }
      const a = group(src, j);
      if (a) { out += root === null ? `sqrt(${fromLatex(a[0])})` : `((${fromLatex(a[0])})^(1/(${fromLatex(root)})))`; i = a[1]; continue; }
    }
    const cmd = /^\\([A-Za-z]+)/.exec(rest);
    if (cmd) {
      const name = cmd[1];
      out += name === 'cdot' || name === 'times' ? '*' : name === 'div' ? '/' : NAMES[name] ?? name;
      i += cmd[0].length;
      if (src[i] === ' ' && (name === 'cdot' || name === 'times' || name === 'div')) i++;
      continue;
    }
    if ((src[i] === '^' || src[i] === '_') && src[i + 1] === '{') {
      const a = group(src, i + 1);
      if (a) { out += src[i] === '^' ? `^(${fromLatex(a[0])})` : `_${fromLatex(a[0])}`; i = a[1]; continue; }
    }
    out += src[i] === '{' ? '(' : src[i] === '}' ? ')' : src[i];
    i++;
  }
  return out;
}

// ---- a plain formula to LaTeX ----

type Node =
  | { t: 'num' | 'id'; v: string }
  | { t: 'neg'; a: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | 'imp'; a: Node; b: Node }
  | { t: 'pow'; a: Node; b: Node }
  | { t: 'paren'; a: Node }
  | { t: 'call'; f: string; args: Node[] };

const FUNCS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh', 'tanh', 'log', 'exp', 'min', 'max']);
const GREEK = new Set(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'theta', 'lambda', 'mu', 'pi', 'rho', 'sigma', 'phi', 'omega', 'tau']);
const TOKEN = /\s*(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[A-Za-zπ_][A-Za-z0-9_]*|[-+*/^(),])/y;

function tokens(s: string): string[] | null {
  const out: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < s.length) {
    if (/^\s*$/.test(s.slice(TOKEN.lastIndex))) break;
    const m = TOKEN.exec(s);
    if (!m) return null;
    out.push(m[1]);
  }
  return out;
}

/** Reads a formula into a tree; null when it is not one this understands. */
function read(s: string): Node | null {
  const t = tokens(s);
  if (!t) return null;
  let i = 0;
  const peek = () => t[i], next = () => t[i++];
  const isAtomStart = (x?: string) => !!x && (/^[\d.A-Za-zπ_(]/.test(x));
  const sum = (): Node | null => {
    let a = product();
    while (a && (peek() === '+' || peek() === '-')) { const op = next() as '+' | '-', b = product(); if (!b) return null; a = { t: 'bin', op, a, b }; }
    return a;
  };
  const product = (): Node | null => {
    let a = unary();
    while (a) {
      const x = peek();
      if (x === '*' || x === '/') { next(); const b = unary(); if (!b) return null; a = { t: 'bin', op: x, a, b }; }
      else if (isAtomStart(x)) { const b = unary(); if (!b) return null; a = { t: 'bin', op: 'imp', a, b }; }
      else break;
    }
    return a;
  };
  const unary = (): Node | null => {
    if (peek() === '-') { next(); const a = unary(); return a && { t: 'neg', a }; }
    if (peek() === '+') { next(); return unary(); }
    return power();
  };
  const power = (): Node | null => {
    const a = atom();
    if (a && peek() === '^') { next(); const b = unary(); return b && { t: 'pow', a, b }; }
    return a;
  };
  const atom = (): Node | null => {
    const x = next();
    if (x === undefined) return null;
    if (/^[\d.]/.test(x)) return { t: 'num', v: x };
    if (x === '(') { const a = sum(); return a && next() === ')' ? { t: 'paren', a } : null; }
    if (/^[A-Za-zπ_]/.test(x)) {
      if (peek() !== '(') return { t: 'id', v: x === 'π' ? 'pi' : x };
      next();
      const args: Node[] = [];
      while (peek() !== ')') { const a = sum(); if (!a) return null; args.push(a); if (peek() === ',') next(); else if (peek() !== ')') return null; }
      next();
      return { t: 'call', f: x, args };
    }
    return null;
  };
  const tree = sum();
  return tree && i === t.length ? tree : null;
}

const inner = (n: Node): Node => (n.t === 'paren' ? inner(n.a) : n);
function tex(n: Node): string {
  switch (n.t) {
    case 'num': return n.v;
    case 'id': return GREEK.has(n.v) ? `\\${n.v}` : n.v.length > 1 && !/\d/.test(n.v) ? `\\mathrm{${n.v}}` : n.v;
    case 'neg': return `-${n.a.t === 'bin' && (n.a.op === '+' || n.a.op === '-') ? `\\left(${tex(n.a)}\\right)` : tex(n.a)}`;
    case 'paren': return `\\left(${tex(n.a)}\\right)`;
    case 'pow': return `${n.a.t === 'bin' || n.a.t === 'neg' ? `\\left(${tex(n.a)}\\right)` : tex(n.a)}^{${tex(inner(n.b))}}`;
    case 'bin':
      if (n.op === '/') return `\\frac{${tex(inner(n.a))}}{${tex(inner(n.b))}}`;
      if (n.op === '*') return `${tex(n.a)}\\cdot ${tex(n.b)}`;
      if (n.op === 'imp') return `${tex(n.a)}${n.a.t === 'num' && n.b.t === 'num' ? '\\cdot ' : ' '}${n.b.t === 'bin' && (n.b.op === '+' || n.b.op === '-') ? `\\left(${tex(n.b)}\\right)` : tex(n.b)}`;
      return `${tex(n.a)} ${n.op} ${tex(n.b)}`;
    case 'call': {
      const args = n.args.map(tex).join(', ');
      if (n.f === 'sqrt' && n.args.length === 1) return `\\sqrt{${tex(inner(n.args[0]))}}`;
      if (n.f === 'abs' && n.args.length === 1) return `\\left|${tex(inner(n.args[0]))}\\right|`;
      if (n.f === 'ln') return `\\ln\\left(${args}\\right)`;
      if (FUNCS.has(n.f)) return `\\${n.f}\\left(${args}\\right)`;
      return `${n.f.length > 1 ? `\\mathrm{${n.f}}` : n.f}\\left(${args}\\right)`;
    }
  }
}

/** A formula as LaTeX; null when it cannot be read (it is then shown as typed). A formula already in LaTeX is used as it is. */
export function toTex(formula: string): string | null {
  if (formula.includes('\\')) return formula;
  const t = read(/[{]/.test(formula) ? fromLatex(formula) : formula);
  return t && tex(t);
}

/** The equation on a list row (`f(x) = x^2/4 {color=red}`) as LaTeX, or null when the row is not an equation of this kind. */
export function rowTex(text: string): string | null {
  const m = /^\s*([A-Za-z]\w*\s*\(\s*x(?:\s*,\s*y)?\s*\)|[yz])\s*=\s*(.+?)\s*(\{[^{}]*\})?\s*$/.exec(text);
  if (!m) return null;
  const body = m[3] && new RegExp(`^\\{\\s*(${STYLE_KEYS.join('|')})\\s*(=|,|\\})`, 'i').test(m[3]) && !m[2].includes('\\') ? m[2] : m[3] ? m[2] + m[3] : m[2];
  const right = toTex(body);
  return right && `${m[1].replace(/\s+/g, '')} = ${right}`;
}
