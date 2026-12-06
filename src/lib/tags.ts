/**
 * Tags: a word after a # in a note, like #exam or #week3/review (letters, digits, _ - and / for nesting; at least
 * one letter, so #1 is not a tag). A tag starts at the beginning of a line or after a space or "(", so a web
 * address with a #fragment, a heading ("# Title") and colors in styled text are left alone. Code, math, HTML tags
 * and link addresses are skipped. Tags match without regard to case.
 */

/** Blanks out what cannot hold a tag, keeping every other character where it was. */
export function maskNonTags(text: string): string {
  const blank = (m: string) => m.replace(/[^\n]/g, ' ');
  return text
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?(?:\n\1[^\n]*(?=\n|$)|$)/gm, blank) // fenced code
    .replace(/`[^`\n]*`/g, blank)
    .replace(/\$\$[\s\S]*?\$\$/g, blank)
    .replace(/\$[^$\n]+\$/g, blank)
    .replace(/<[^>\n]*>/g, blank)
    .replace(/\]\([^)\n]*\)/g, blank)
    .replace(/\bhttps?:\/\/\S+/g, blank);
}

const TAG = /(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu;

/** The text of a tag as it is matched. */
export const tagKey = (tag: string) => tag.toLowerCase();

/** Cleans what the regular expression took: no trailing - or /, and at least one letter. */
function clean(raw: string): string | null {
  const tag = raw.replace(/[-/]+$/, '');
  return /\p{L}/u.test(tag) ? tag : null;
}

/** Every tag in a body, each once (by its first spelling), in the order they appear. */
export function tagsIn(body: string): string[] {
  if (!body.includes('#')) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of maskNonTags(body).matchAll(TAG)) {
    const tag = clean(m[2]);
    if (tag && !seen.has(tagKey(tag))) { seen.add(tagKey(tag)); out.push(tag); }
  }
  return out;
}

/** Where the tags of one line are: for highlighting. Offsets are within the line, and include the #. */
export function tagRanges(line: string): { from: number; to: number; tag: string }[] {
  if (!line.includes('#')) return [];
  const out: { from: number; to: number; tag: string }[] = [];
  for (const m of maskNonTags(line).matchAll(TAG)) {
    const tag = clean(m[2]);
    if (!tag) continue;
    const from = m.index! + m[1].length;
    out.push({ from, to: from + 1 + tag.length, tag });
  }
  return out;
}

/** Whether a note with these tags matches a wanted tag: the same tag, or one nested under it (#exam matches #exam/final). */
export function hasTag(tags: string[], wanted: string): boolean {
  const w = tagKey(wanted);
  return tags.some((t) => { const k = tagKey(t); return k === w || k.startsWith(`${w}/`); });
}

/** Every tag across notes, with how many notes use it, most used first. */
export function tagCounts(bodies: string[]): { tag: string; count: number }[] {
  const counts = new Map<string, { tag: string; count: number }>();
  for (const b of bodies) for (const t of tagsIn(b)) {
    const e = counts.get(tagKey(t));
    if (e) e.count++; else counts.set(tagKey(t), { tag: t, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** The tag being typed at the end of `before` (the text of a line up to the cursor), if there is one: where its text starts, and what has been typed. */
export function partialTag(before: string): { start: number; prefix: string } | null {
  const m = /(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)$/u.exec(maskNonTags(before));
  return m ? { start: m.index + m[1].length + 1, prefix: m[2] } : null;
}

/** Known tags that start with what was typed (not the same tag), most used first, at most `limit`. */
export function suggestTags(prefix: string, known: { tag: string; count: number }[], limit = 6): string[] {
  const p = tagKey(prefix);
  return known.filter((k) => tagKey(k.tag).startsWith(p) && tagKey(k.tag) !== p).slice(0, limit).map((k) => k.tag);
}
