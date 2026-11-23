// Adapted from Obsidian Latex Suite (MIT, Copyright (c) 2022 artisticat1). See THIRD_PARTY_NOTICES.md.
/**
 * Finding the math in a note: inline `$…$` and display `$$…$$`.
 * Dollar signs for money (`$5 and $6`), escaped dollars, and anything inside code are left alone.
 */

export type MathRange = {
  /** The whole thing, delimiters included. */
  from: number;
  to: number;
  /** Just the math between the delimiters. */
  innerFrom: number;
  innerTo: number;
  display: boolean;
};

const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);
const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

/** Every math range in the text, in order. */
export function findMath(doc: string): MathRange[] {
  const out: MathRange[] = [];
  const n = doc.length;
  let i = 0;
  let fence: string | null = null; // inside a ``` or ~~~ block: its marker

  while (i < n) {
    // Fenced code blocks are checked at the start of a line.
    if (i === 0 || doc[i - 1] === '\n') {
      const line = doc.slice(i, doc.indexOf('\n', i) === -1 ? n : doc.indexOf('\n', i));
      const m = line.match(/^\s{0,3}(```+|~~~+)/);
      if (m) {
        if (!fence) fence = m[1][0].repeat(3);
        else if (m[1].startsWith(fence)) fence = null;
        i += line.length + 1;
        continue;
      }
    }
    if (fence) {
      const nl = doc.indexOf('\n', i);
      i = nl === -1 ? n : nl + 1;
      continue;
    }

    const c = doc[i];
    if (c === '\\') { i += 2; continue; } // an escaped character, including \$

    if (c === '`') {
      // An inline code span: skip to the run of backticks that closes it.
      let run = 1;
      while (doc[i + run] === '`') run++;
      const close = doc.indexOf('`'.repeat(run), i + run);
      let end = close;
      while (end !== -1 && doc[end + run] === '`') end = doc.indexOf('`'.repeat(run), end + run + 1); // a longer run does not close it
      if (end === -1) { i += run; continue; }
      i = end + run;
      continue;
    }

    if (c !== '$') { i++; continue; }

    if (doc[i + 1] === '$') {
      const close = findClose(doc, i + 2, '$$');
      if (close !== -1) {
        out.push({ from: i, to: close + 2, innerFrom: i + 2, innerTo: close, display: true });
        i = close + 2;
      } else {
        // A lone `$$` is an empty inline formula: what you get right after typing "$" and having it paired.
        out.push({ from: i, to: i + 2, innerFrom: i + 1, innerTo: i + 1, display: false });
        i += 2;
      }
      continue;
    }

    // Inline: no space after the opening $, no space before the closing one, and the closing one is not followed by a digit.
    if (!isSpace(doc[i + 1])) {
      let j = i + 1;
      let found = -1;
      while (j < n) {
        const k = findClose(doc, j, '$', true);
        if (k === -1) break;
        if (!isSpace(doc[k - 1]) && !isDigit(doc[k + 1]) && doc[k + 1] !== '$') { found = k; break; }
        j = k + 1;
      }
      if (found !== -1) {
        out.push({ from: i, to: found + 1, innerFrom: i + 1, innerTo: found, display: false });
        i = found + 1;
        continue;
      }
    }
    i++;
  }
  return out;
}

/** The next unescaped `delimiter` at or after `from`. Inline math cannot cross a blank line. */
function findClose(doc: string, from: number, delimiter: string, inline = false): number {
  for (let j = from; j < doc.length; j++) {
    const c = doc[j];
    if (c === '\\') { j++; continue; }
    if (inline && c === '\n' && doc[j + 1] === '\n') return -1;
    if (doc.startsWith(delimiter, j)) return j;
  }
  return -1;
}

export type MathContext = {
  range: MathRange;
  display: boolean;
  /** Inside \text{…} (and friends) within the math: it behaves like plain text. */
  inText: boolean;
};

const TEXT_COMMANDS = new Set(['text', 'textrm', 'textbf', 'textit', 'textsf', 'texttt', 'mbox', 'hbox']);

/** The math that `pos` is inside (including right next to its delimiters' inner edge), if any. */
export function mathContextAt(doc: string, pos: number, ranges: MathRange[] = findMath(doc)): MathContext | null {
  const range = ranges.find((r) => pos >= r.innerFrom && pos <= r.innerTo);
  if (!range) return null;
  return { range, display: range.display, inText: insideText(doc.slice(range.innerFrom, pos)) };
}

/** Is the end of this piece of math inside a \text{ … } group? */
function insideText(before: string): boolean {
  const stack: boolean[] = []; // true for a group that opened with a text command
  for (let i = 0; i < before.length; i++) {
    const c = before[i];
    if (c === '\\') {
      const m = before.slice(i + 1).match(/^[a-zA-Z]+/);
      if (m) {
        i += m[0].length;
        if (TEXT_COMMANDS.has(m[0]) && before[i + 1] === '{') { stack.push(true); i++; }
      } else i++; // \{ \} \, and so on
    } else if (c === '{') stack.push(false);
    else if (c === '}') stack.pop();
  }
  return stack.some(Boolean);
}

/** Names of the \begin{…} environments still open at the end of this piece of math, innermost last. */
export function openEnvironments(before: string): string[] {
  const stack: string[] = [];
  for (const m of before.matchAll(/\\(begin|end)\{([a-zA-Z*]+)\}/g)) {
    if (m[1] === 'begin') stack.push(m[2]);
    else {
      const at = stack.lastIndexOf(m[2]);
      if (at >= 0) stack.length = at;
    }
  }
  return stack;
}
