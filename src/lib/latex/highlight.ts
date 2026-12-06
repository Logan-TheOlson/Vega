/**
 * Colors for LaTeX while it is being edited: commands, environments, numbers, operators, comments, and brackets
 * that take a color by how deeply they are nested (so a matching pair is easy to see). Pure: it only says which
 * stretch of the text is what; the editor turns that into colors.
 */
export type Token = { from: number; to: number; kind: 'cmd' | 'env' | 'num' | 'op' | 'comment' | 'err' | 'b0' | 'b1' | 'b2' | 'b3' };

const OPEN = '([{', CLOSE = ')]}';
// comment | \begin \end | \{ \} | other commands | number | operators | ( ) [ ] { }
const TOKEN = /(%[^\n]*)|(\\(?:begin|end)(?![A-Za-z@]))|\\([{}])|(\\[A-Za-z@]+|\\.)|(\d+(?:\.\d+)?)|([=+\-*/<>^_&|!,;:]+)|([([{)\]}])/g;
/** \left, \right and the \big family: they take the color of the bracket they go with. */
const SIZED = /^\\(?:left|right|(?:big|Big|bigg|Bigg)[lr]?)$/;
const CLOSING_SIZED = /^\\(?:right|(?:big|Big|bigg|Bigg)r)$/;

export function highlightLatex(src: string): Token[] {
  const out: Token[] = [];
  const stack: string[] = [];
  /** A \left, \right or \big… waiting for the bracket right after it. */
  let sized: { at: number; end: number; closing: boolean } | null = null;
  for (const m of src.matchAll(TOKEN)) {
    const from = m.index!, to = from + m[0].length;
    const bracket = m[3] ?? m[7];
    if (bracket) {
      const mine = sized && /^\s*$/.test(src.slice(sized.end, from)) ? sized : null;
      let kind: Token['kind'];
      if (OPEN.includes(bracket)) { kind = `b${stack.length % 4}` as Token['kind']; stack.push(bracket); }
      // After \right any closing bracket goes with the last opening one, so half-open intervals like \left( 0,1 \right] are fine.
      else if (stack.length && (mine?.closing || OPEN.indexOf(stack[stack.length - 1]) === CLOSE.indexOf(bracket))) { stack.pop(); kind = `b${stack.length % 4}` as Token['kind']; }
      else kind = 'err';
      out.push({ from, to, kind });
      if (mine) out[mine.at].kind = kind;
      sized = null;
      continue;
    }
    sized = null;
    if (m[1]) out.push({ from, to, kind: 'comment' });
    else if (m[2]) {
      out.push({ from, to, kind: 'env' });
      const name = /^\{[A-Za-z*]+\}/.exec(src.slice(to)); // \begin{align*}: the name is colored like the command
      if (name) out.push({ from: to, to: to + name[0].length, kind: 'env' });
    } else if (m[4]) {
      out.push({ from, to, kind: m[4] === '\\\\' ? 'op' : 'cmd' });
      if (SIZED.test(m[4])) sized = { at: out.length - 1, end: to, closing: CLOSING_SIZED.test(m[4]) };
    } else if (m[5]) out.push({ from, to, kind: 'num' });
    else out.push({ from, to, kind: 'op' });
  }
  // The \begin{name} part may overlap a later match of the braces; keep the first claim on each stretch.
  const done: Token[] = [];
  let end = 0;
  for (const t of out.sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (t.from < end) continue;
    done.push(t);
    end = t.to;
  }
  return done;
}
