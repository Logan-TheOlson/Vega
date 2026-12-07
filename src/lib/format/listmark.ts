/**
 * How list markers are drawn. A note stores plain Markdown markers, and the editor shows them as nicer ones:
 * `-` dots, `*` stars and `+` squares for bullets; `1.` and `1)` for numbers. Deeper levels change the look.
 */

const BULLETS: Record<string, string[]> = { '-': ['•', '◦', '▪'], '*': ['✦', '✧', '⋆'], '+': ['■', '□', '▫'] };

/** The mark for a bullet written with `marker`, at a nesting level (0 is the top). */
export const bulletGlyph = (marker: string, level: number): string => (BULLETS[marker] ?? BULLETS['-'])[level % 3];

/** a, b, … z, aa, ab, … */
export function letters(n: number): string {
  let out = '';
  for (let k = Math.max(1, n); k > 0; k = Math.floor((k - 1) / 26)) out = String.fromCharCode(97 + ((k - 1) % 26)) + out;
  return out;
}

/** i, ii, iii, iv, … (numbers past 3999 stay as digits). */
export function roman(n: number): string {
  if (n < 1 || n > 3999) return String(n);
  const parts: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let out = '';
  for (const [v, s] of parts) while (n >= v) { out += s; n -= v; }
  return out;
}

const FORMS: Record<string, ((n: number) => string)[]> = {
  '.': [String, letters, roman], // 1.  then a.  then i.
  ')': [letters, roman, String] // a)  then i)  then 1)
};

/** The mark for item number `n` written with `1.` or `1)`, at a nesting level (0 is the top). */
export function numberMark(n: number, delimiter: string, level: number): string {
  return FORMS[delimiter === ')' ? ')' : '.'][level % 3](n) + delimiter;
}

/** Typing `a.` (or `b.`…) then a space at the start of a line starts a lettered list: the `)` form shows a), b), … */
export function letterStart(before: string): { from: number; marker: string } | null {
  const m = /^(\s*)([a-z])\.$/.exec(before);
  return m ? { from: m[1].length, marker: `${m[2].charCodeAt(0) - 96})` } : null;
}
