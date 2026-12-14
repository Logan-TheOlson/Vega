/**
 * Snippets: short triggers typed in math that expand into LaTeX ("sq" becomes \sqrt{}).
 * This file is the matching and expanding; the default set is in defaultSnippets.ts.
 *
 * The replacement syntax and matching rules follow Obsidian Latex Suite (MIT; see THIRD_PARTY_NOTICES.md):
 *   $0 $1 $2 …    places the cursor can jump between with Tab; $0 comes first. The same number twice is mirrored.
 *   ${0:text}     a blank with some text already in it, selected so typing replaces it
 *   [[0]] [[1]]   the text captured by (…) groups in a regex trigger, counting from 0
 *   ${VISUAL}     the selected text, for snippets that wrap a selection
 */

import { withVariables } from './snippetVariables';

export type SnippetMode = 'math' | 'inline' | 'display' | 'text' | 'any';

export type Snippet = {
  id: string;
  trigger: string;
  replacement: string;
  /** Where it works: any math, only inline math, only display math, only outside math, or anywhere. */
  mode: SnippetMode;
  /** Expands the moment the trigger is typed. If off, it expands when you press Tab after it. */
  auto: boolean;
  /** The trigger only counts when it is not glued to the end of a word. */
  word: boolean;
  /** The trigger is a regular expression. */
  regex: boolean;
  /** Typing the trigger with text selected wraps that text (the replacement uses ${VISUAL}). */
  visual: boolean;
  enabled: boolean;
  /** Higher wins when several snippets match at once. Normally 0. */
  priority?: number;
  /** A note shown in the snippets editor. */
  description?: string;
};

/** Where the cursor is: inside inline math, inside display math, or in text (outside math or inside \text{…}). */
export type Where = 'inline' | 'display' | 'text';

export function allowsWhere(mode: SnippetMode, where: Where): boolean {
  switch (mode) {
    case 'any': return true;
    case 'math': return where !== 'text';
    case 'inline': return where === 'inline';
    case 'display': return where === 'display';
    case 'text': return where === 'text';
  }
}

export type Compiled = { snippet: Snippet; re: RegExp | null };
/** Where the note's snippets come from (set by the note editor), for anything else that expands them, such as a figure's equation list. */
export const noteSnippets = { get: (): Compiled[] => [] };

/** Prepares snippets for matching: drops disabled and broken ones. */
export function compileSnippets(snippets: Snippet[]): Compiled[] {
  const out: Compiled[] = [];
  for (const snippet of snippets) {
    if (!snippet.enabled || !snippet.trigger) continue;
    if (!snippet.regex) { out.push({ snippet, re: null }); continue; }
    try { out.push({ snippet, re: new RegExp(`(?:${withVariables(snippet.trigger)})$`) }); } catch { /* an invalid pattern never matches */ }
  }
  return out;
}

export type Match = { snippet: Snippet; /** where the trigger starts in `before` */ start: number; groups: string[] };

const isLetter = (c: string | undefined) => !!c && /[A-Za-z]/.test(c);
const isWordChar = (c: string | undefined) => !!c && /[A-Za-z0-9]/.test(c);

/**
 * The snippet whose trigger ends `before` (the text up to and including the cursor), if any.
 * `auto` picks between snippets that expand as you type and ones that wait for Tab.
 *
 * When several match, the one with the higher priority wins; then the one that matched the most text ("ddot"
 * beats "dot"); and on a tie a plain trigger beats a pattern, so a snippet you write yourself is not overruled
 * by a general built-in pattern.
 */
export function findSnippet(compiled: Compiled[], before: string, where: Where, auto: boolean): Match | null {
  let best: (Match & { length: number; plain: boolean; priority: number }) | null = null;
  for (const { snippet, re } of compiled) {
    if (snippet.auto !== auto || snippet.visual || !allowsWhere(snippet.mode, where)) continue;
    let start: number;
    let groups: string[] = [];
    if (re) {
      const m = re.exec(before);
      if (!m) continue;
      start = m.index;
      groups = m.slice(1).map((g) => g ?? '');
    } else {
      if (!before.endsWith(snippet.trigger)) continue;
      start = before.length - snippet.trigger.length;
    }
    const prev = before[start - 1];
    if (snippet.word && isWordChar(prev)) continue;
    // Typing \sin should not turn "sin" into \sin again: a letter trigger right after a backslash is part of a command.
    if (prev === '\\' && isLetter(before[start])) continue;

    const length = before.length - start;
    const plain = !re;
    const priority = snippet.priority ?? 0;
    const better =
      !best ||
      priority > best.priority ||
      (priority === best.priority && (length > best.length || (length === best.length && plain && !best.plain)));
    if (better) best = { snippet, start, groups, length, plain, priority };
  }
  return best && { snippet: best.snippet, start: best.start, groups: best.groups };
}

/** The visual (wrap-the-selection) snippet for a typed character, if there is one. */
export function findVisualSnippet(compiled: Compiled[], typed: string, where: Where): Snippet | null {
  for (const { snippet } of compiled) {
    if (snippet.visual && snippet.trigger === typed && allowsWhere(snippet.mode, where)) return snippet;
  }
  return null;
}

export type Expansion = {
  /** Text to insert when there are no places to jump to. */
  text: string;
  /** For CodeMirror's snippet(): the same text with ${1}-style fields. Null when there are none. */
  template: string | null;
};

const MARK = '\u0001'; // stands in for "$" inside text that came from the document, so it cannot be read as a tabstop

/** Fills in a replacement: captured groups, the selection, and the tab stops. */
export function expand(replacement: string, groups: string[] = [], visual = ''): Expansion {
  const safe = (s: string) => s.replaceAll('$', MARK);
  let t = replacement.replaceAll('${VISUAL}', safe(visual)).replace(/\[\[(\d+)\]\]/g, (_, i) => safe(groups[Number(i)] ?? ''));
  // A blank is "$1" or "${1:default text}".
  const stops = /\$(\d+)|\$\{(\d+):([^}]*)\}/g;
  if (!stops.test(t)) return { text: t.replaceAll(MARK, '$'), template: null };

  const plain = t.replace(stops, (_m, _a, _b, dflt) => dflt ?? '').replaceAll(MARK, '$');
  // Latex Suite counts blanks from 0; CodeMirror's fields start at 1.
  t = t
    .replace(/\$(\d+)/g, (_m, n) => `\${${Number(n) + 1}}`)
    .replace(/\$\{(\d+):([^}]*)\}/g, (_m, n, d) => `\${${Number(n) + 1}:${d}}`)
    .replaceAll(MARK, '$')
    // CodeMirror reads \{ and \} as escaped braces and would drop the backslash, so a literal one is written \\{
    .replace(/\\([{}])/g, '\\\\$1');
  return { text: plain, template: t };
}

/** Snippets that did not come from the user are rebuilt from this when "Reset" is used. */
export function newSnippetId(existing: Snippet[]): string {
  let n = 1;
  const ids = new Set(existing.map((s) => s.id));
  while (ids.has(`u${n}`)) n++;
  return `u${n}`;
}

/** Checks a snippet the user typed in; returns what is wrong with it, or null. */
export function snippetProblem(s: Pick<Snippet, 'trigger' | 'regex' | 'replacement'>): string | null {
  if (!s.trigger) return 'A trigger is needed.';
  if (s.regex) {
    try { new RegExp(`(?:${withVariables(s.trigger)})$`); } catch { return 'That regular expression is not valid.'; }
  }
  return null;
}

const MODES: SnippetMode[] = ['math', 'inline', 'display', 'text', 'any'];

/**
 * Makes a stored snippet list safe to use: bad entries are dropped, missing fields filled in, and ids made unique.
 * Returns null when nothing usable is left, so the caller can fall back to the defaults.
 */
export function normalizeSnippets(raw: unknown): Snippet[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Snippet[] = [];
  const ids = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== 'object' || typeof r.trigger !== 'string' || typeof r.replacement !== 'string' || !r.trigger) continue;
    let id = typeof r.id === 'string' && r.id && !ids.has(r.id) ? r.id : '';
    for (let n = 1; !id; n++) if (!ids.has(`u${n}`)) id = `u${n}`;
    ids.add(id);
    out.push({
      id,
      trigger: r.trigger,
      replacement: r.replacement,
      mode: MODES.includes(r.mode) ? r.mode : 'math',
      auto: r.auto !== false,
      word: r.word === true,
      regex: r.regex === true,
      visual: r.visual === true,
      enabled: r.enabled !== false,
      ...(typeof r.priority === 'number' && Number.isFinite(r.priority) && r.priority !== 0 ? { priority: r.priority } : {}),
      ...(typeof r.description === 'string' && r.description ? { description: r.description } : {})
    });
  }
  return out.length ? out : null;
}
