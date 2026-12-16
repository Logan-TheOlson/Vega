/**
 * A small, safe Markdown to HTML: what module docs and descriptions use (headings, paragraphs, lists, quotes, code,
 * bold, italic, links). Everything is escaped first, so the result may be shown as HTML. Not a full Markdown.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Bold, italic and links, on text that is already escaped. */
function marks(e: string): string {
  return e
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noreferrer">$1</a>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_([^_\s][^_\n]*?)_(?![\w])/g, '$1<em>$2</em>');
}

/** One line of text: code spans are kept as they are, the rest gets bold, italic and links. */
export function inline(text: string): string {
  return text.split(/(`[^`\n]+`)/).map((p, i) => (i % 2 ? `<code>${esc(p.slice(1, -1))}</code>` : marks(esc(p)))).join('');
}

/** Block Markdown to HTML. Headings become h4 to h6, so they sit below the page's own headings. */
export function markdown(src: string): string {
  const out: string[] = [];
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null;
  let quote: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`);
    if (quote.length) out.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`);
    para = []; list = null; quote = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flush();
      const code: string[] = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) code.push(lines[i]);
      out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    const li = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line);
    const q = /^\s*>\s?(.*)$/.exec(line);
    if (!line.trim()) flush();
    else if (h) { flush(); out.push(`<h${Math.min(3, h[1].length) + 3}>${inline(h[2])}</h${Math.min(3, h[1].length) + 3}>`); }
    else if (li) {
      const tag = li[1] ? 'ul' : 'ol';
      if (list && list.tag !== tag) flush();
      if (para.length || quote.length) flush();
      (list ??= { tag, items: [] }).items.push(li[3]);
    } else if (q) { if (para.length || list) flush(); quote.push(q[1]); }
    else { if (list || quote.length) flush(); para.push(line.trim()); }
  }
  flush();
  return out.join('');
}
