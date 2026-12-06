/**
 * Tags belong to a note and are kept in its header, so the notes' text is only text. A tag is letters, digits, _ - and /
 * (for nesting, like exam/final), with at least one letter. Tags match without regard to case.
 */

/** The text of a tag as it is matched. */
export const tagKey = (tag: string) => tag.toLowerCase();

/** What someone typed made into a tag: a leading # is dropped and spaces become dashes. Null if it cannot be one. */
export function cleanTag(input: string): string | null {
  const tag = input.trim().replace(/^#+/, '').replace(/\s+/g, '-').replace(/[-/]+$/, '').replace(/^[-/]+/, '');
  return /^[\p{L}\p{N}_/-]+$/u.test(tag) && /\p{L}/u.test(tag) ? tag : null;
}

/** A tag list made safe: bad entries dropped, each tag once (by its first spelling). */
export function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const t = typeof r === 'string' ? cleanTag(r) : null;
    if (t && !seen.has(tagKey(t))) { seen.add(tagKey(t)); out.push(t); }
  }
  return out;
}

/**
 * Notes written before tags had a place of their own marked them in the text, as #exam. This finds those, so they
 * can be turned into real tags once (after a #, at the start of a line or after a space or "(").
 */
export function tagsInText(body: string): string[] {
  if (!body.includes('#')) return [];
  const blank = (m: string) => m.replace(/[^\n]/g, ' ');
  const text = body
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?(?:\n\1[^\n]*(?=\n|$)|$)/gm, blank)
    .replace(/`[^`\n]*`/g, blank).replace(/\$\$[\s\S]*?\$\$/g, blank).replace(/\$[^$\n]+\$/g, blank)
    .replace(/<[^>\n]*>/g, blank).replace(/\]\([^)\n]*\)/g, blank).replace(/\bhttps?:\/\/\S+/g, blank);
  return normalizeTags([...text.matchAll(/(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gu)].map((m) => m[2]));
}

/** Whether a note with these tags matches a wanted tag: the same tag, or one nested under it (exam matches exam/final). */
export function hasTag(tags: string[], wanted: string): boolean {
  const w = tagKey(wanted);
  return tags.some((t) => { const k = tagKey(t); return k === w || k.startsWith(`${w}/`); });
}

/** Known tags that start with what was typed (not the same tag), most used first, at most `limit`. */
export function suggestTags(prefix: string, known: { tag: string; count: number }[], limit = 6): string[] {
  const p = tagKey(prefix.replace(/^#+/, ''));
  return known.filter((k) => tagKey(k.tag).startsWith(p) && tagKey(k.tag) !== p).slice(0, limit).map((k) => k.tag);
}
