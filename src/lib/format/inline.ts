/**
 * Inline formatting that Markdown has no syntax for is written as small HTML tags, which every Markdown tool
 * leaves alone: <u>…</u>, <sup>…</sup>, <sub>…</sub>, and <span style="color:#e55;font-size:18px">…</span> for color, highlight, font and size.
 * Alignment is a comment at the end of a line: <!--center-->. This file finds those tags in a line of text.
 */

/** The only CSS properties a note can set, so pasted or imported text cannot style anything else. */
export const ALLOWED_PROPS = new Set(['color', 'background-color', 'font-size', 'font-family']);

const SAFE_VALUE = /^[#\w\s.,%'"()-]+$/;

/** Reads `color:red;font-size:18px` into a map, dropping anything that is not allowed. */
export function parseStyle(style: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of style.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const prop = part.slice(0, i).trim().toLowerCase();
    const value = part.slice(i + 1).trim();
    if (ALLOWED_PROPS.has(prop) && value && SAFE_VALUE.test(value) && !/url|expression|javascript/i.test(value)) out.set(prop, value);
  }
  return out;
}

export function styleString(map: Map<string, string>): string {
  return [...map].map(([k, v]) => `${k}:${v}`).join(';');
}

/** Tags with no attributes: underline, superscript and subscript (a span carries a style instead). */
export type SimpleTag = 'u' | 'sup' | 'sub';
export type InlineTag = {
  tag: SimpleTag | 'span';
  openFrom: number;
  openTo: number;
  closeFrom: number;
  closeTo: number;
  /** The CSS of a span (already filtered); empty for the simple tags. */
  style: Map<string, string>;
};

const TAG = /<(u|sup|sub|span)(?:\s+style="([^"]*)")?>|<\/(u|sup|sub|span)>/g;

/** The matched <u>, <sup>, <sub> and <span style> pairs in one line (tags that are never closed are left out). */
export function scanInline(line: string): InlineTag[] {
  const stack: { tag: InlineTag['tag']; from: number; to: number; style: Map<string, string> }[] = [];
  const out: InlineTag[] = [];
  for (const m of line.matchAll(TAG)) {
    const at = m.index!;
    if (m[3]) {
      const k = stack.map((s) => s.tag).lastIndexOf(m[3] as InlineTag['tag']);
      if (k < 0) continue;
      const open = stack[k];
      stack.length = k;
      out.push({ tag: open.tag, openFrom: open.from, openTo: open.to, closeFrom: at, closeTo: at + m[0].length, style: open.style });
    } else if (m[1] !== 'span' || m[2] !== undefined) {
      stack.push({ tag: m[1] as InlineTag['tag'], from: at, to: at + m[0].length, style: parseStyle(m[2] ?? '') });
    }
  }
  return out.sort((a, b) => a.openFrom - b.openFrom);
}

export type Align = 'left' | 'center' | 'right' | 'justify';
const ALIGN = /\s*<!--(left|center|right|justify)-->\s*$/;
const IMAGE = /!\[[^\]]*\]\([^)\s]+\)/g;

/** How a line is aligned, and where its alignment comment starts (the comment is not part of its text). `marked` says there is one. */
export function lineAlign(line: string): { align: Align; from: number; marked: boolean } {
  const m = ALIGN.exec(line);
  return m ? { align: m[1] as Align, from: m.index, marked: true } : { align: 'left', from: line.length, marked: false };
}

/** A line with nothing on it but pictures. */
export function isImageLine(line: string): boolean {
  const text = line.replace(ALIGN, '');
  return text.includes('![') && text.replace(IMAGE, '').trim() === '' && text.trim() !== '';
}

/** The alignment a line shows: what its comment says, or else centered for a line of pictures and left for anything else. */
export function effectiveAlign(line: string): Align {
  const { align, marked } = lineAlign(line);
  return marked ? align : isImageLine(line) ? 'center' : 'left';
}

/** The line without its alignment comment. */

/** What formatting applies at `offset` in a line: the simple tags around it, and the color/size/font set by the spans. */
export function inlineAt(line: string, offset: number): { tags: Set<string>; style: Map<string, string> } {
  const tags = new Set<string>();
  const style = new Map<string, string>();
  for (const t of scanInline(line)) {
    if (offset < t.openTo || offset > t.closeFrom) continue;
    if (t.tag !== 'span') tags.add(t.tag);
    for (const [k, v] of t.style) style.set(k, v); // inner spans (later in the list) win
  }
  return { tags, style };
}

/** The CSS a simple tag draws with. */
export const TAG_CSS: Record<SimpleTag, string> = {
  u: 'text-decoration:underline',
  sup: 'vertical-align:super;font-size:.75em',
  sub: 'vertical-align:sub;font-size:.75em'
};
