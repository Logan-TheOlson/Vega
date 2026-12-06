/**
 * Colors for LaTeX while it is being edited: commands, environments, numbers, operators, comments, and brackets
 * that take a color by how deeply they are nested (so a matching pair is easy to see). Pure: it only says which
 * stretch of the text is what; the editor turns that into colors.
 */
export type Token = { from: number; to: number; kind: 'cmd' | 'env' | 'num' | 'op' | 'comment' | 'err' | 'b0' | 'b1' | 'b2' | 'b3' };

const OPEN = '([{', CLOSE = ')]}';
const TOKEN = /(%[^\n]*)|(\\(?:begin|end)(?![A-Za-z@]))|(\\[A-Za-z@]+|\\.)|(\d+(?:\.\d+)?)|([=+\-*/<>^_&|!,;:]+)|([([{)\]}])/g;

export function highlightLatex(src: string): Token[] {
  const out: Token[] = [];
  const stack: string[] = [];
  for (const m of src.matchAll(TOKEN)) {
    const from = m.index!, to = from + m[0].length;
    if (m[1]) out.push({ from, to, kind: 'comment' });
    else if (m[2]) {
      out.push({ from, to, kind: 'env' });
      const name = /^\{[A-Za-z*]+\}/.exec(src.slice(to)); // \begin{align*}: the name is colored like the command
      if (name) out.push({ from: to, to: to + name[0].length, kind: 'env' });
    } else if (m[3]) out.push({ from, to, kind: m[3] === '\\\\' ? 'op' : 'cmd' });
    else if (m[4]) out.push({ from, to, kind: 'num' });
    else if (m[5]) out.push({ from, to, kind: 'op' });
    else {
      const c = m[6];
      if (OPEN.includes(c)) { out.push({ from, to, kind: `b${stack.length % 4}` as Token['kind'] }); stack.push(c); }
      else if (stack.length && OPEN.indexOf(stack[stack.length - 1]) === CLOSE.indexOf(c)) { stack.pop(); out.push({ from, to, kind: `b${stack.length % 4}` as Token['kind'] }); }
      else out.push({ from, to, kind: 'err' });
    }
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
