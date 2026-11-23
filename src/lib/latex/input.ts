// Adapted from Obsidian Latex Suite (MIT, Copyright (c) 2022 artisticat1). See THIRD_PARTY_NOTICES.md.
import { EditorState } from '@codemirror/state';
import {
  autoFraction, enclosingEnvironment, enlargeBrackets, fractionTemplate, inNoFractionGroup, inTable, tabBack, tabOut, tabOutByBrackets,
  templateSafe, type TextEdit
} from './edit';
import { findMath, mathContextAt, openEnvironments, type MathContext } from './mathmode';
import { compileSnippets, expand, findSnippet, findVisualSnippet, type Compiled, type Where } from './snippets';

/**
 * What the editor should do in response to a key. Either plain edits, or a snippet with places to jump between.
 * `enlarge` says brackets around tall contents should be re-checked afterwards (see enlargeChanges).
 */
export type Action =
  | { kind: 'edit'; changes: TextEdit[]; cursor: number; enlarge?: boolean }
  | { kind: 'snippet'; template: string; from: number; to: number; enlarge?: boolean };

export { compileSnippets };
export type { Compiled };

const whereOf = (ctx: MathContext | null): Where => (!ctx || ctx.inText ? 'text' : ctx.display ? 'display' : 'inline');

/**
 * The text of this line before `pos`, with room for the longest trigger and a lookbehind. The line break in
 * front of it is included, so a pattern that wants "any character before" (like ([^\\])sin) works at the start of a line.
 */
function lineBefore(doc: string, pos: number): string {
  const start = Math.max(doc.lastIndexOf('\n', pos - 1), 0, pos - 120);
  return doc.slice(start, pos);
}

/** Turns a snippet match into an action, replacing doc[from, to). */
function snippetAction(from: number, to: number, replacement: string, groups: string[], visual: string): Action {
  const e = expand(replacement, groups, visual);
  if (e.template) return { kind: 'snippet', template: e.template, from, to, enlarge: true };
  return { kind: 'edit', changes: [{ from, to, insert: e.text }], cursor: from + e.text.length, enlarge: true };
}

/**
 * After a snippet or a fraction, any pair of brackets in the same equation that now has something tall inside
 * should grow: ( … ) becomes \left( … \right). The changes to make, or none.
 */
export function enlargeChanges(state: EditorState): TextEdit[] {
  const doc = state.doc.toString();
  const ctx = mathContextAt(doc, state.selection.main.head, findMath(doc));
  if (!ctx) return [];
  const base = ctx.range.innerFrom;
  return enlargeBrackets(doc.slice(base, ctx.range.innerTo)).map((e) => ({ from: e.from + base, to: e.to + base, insert: e.insert }));
}

/**
 * Called as a single character is typed at [from, to) (to > from when text is selected).
 * Returns what to do instead of the plain insert, or null to let the editor type it normally.
 */
export function handleTyped(state: EditorState, from: number, to: number, text: string, compiled: Compiled[]): Action | null {
  if ([...text].length !== 1) return null; // pasted text and the like is left alone
  const doc = state.doc.toString();
  const ctx = mathContextAt(doc, from, findMath(doc));
  const where = whereOf(ctx);

  // Typing over a selection can wrap it ("S" -> \sqrt{selection}, "$" -> $selection$), or "/" makes it a numerator.
  if (from !== to) {
    if (text === '/' && ctx && !ctx.inText && !inNoFractionGroup(doc.slice(ctx.range.innerFrom, from))) {
      return { kind: 'snippet', template: fractionTemplate(doc.slice(from, to).trim()), from, to, enlarge: true };
    }
    const v = findVisualSnippet(compiled, text, where);
    return v ? snippetAction(from, to, v.replacement, [], doc.slice(from, to)) : null;
  }

  // Typing a closing bracket in front of the same one (made by an auto-paired opener) steps over it.
  if (ctx && !ctx.inText && ')]}'.includes(text) && doc[from] === text) return moveTo(from + 1);

  // "/" after a numerator makes a fraction, unless it is the second slash of "//" (a snippet).
  if (ctx && !ctx.inText && text === '/') {
    const before = doc.slice(ctx.range.innerFrom, from);
    if (!before.endsWith('/')) {
      const f = autoFraction(before);
      if (f) return { kind: 'snippet', template: fractionTemplate(f.numerator), from: ctx.range.innerFrom + f.start, to: from, enlarge: true };
    }
  }

  const before = lineBefore(doc, from) + text;
  const m = findSnippet(compiled, before, where, true);
  if (m) {
    const triggerLength = before.length - m.start; // includes the character just typed
    return snippetAction(from - (triggerLength - 1), to, m.snippet.replacement, m.groups, '');
  }
  return null;
}

/** Moves the cursor without changing the text. */
const moveTo = (cursor: number): Action => ({ kind: 'edit', changes: [], cursor });

/**
 * Tab: expands a snippet that waits for it, separates matrix cells, or jumps out of the current group.
 * `snippetActive` says the editor is part-way through a snippet's blanks: then Tab belongs to those,
 * except inside a matrix, where it always means "next cell".
 */
export function handleTab(state: EditorState, compiled: Compiled[], snippetActive = false): Action | null {
  const sel = state.selection.main;
  if (!sel.empty) return null;
  const doc = state.doc.toString();
  const pos = sel.from;
  const ctx = mathContextAt(doc, pos, findMath(doc));
  const where = whereOf(ctx);

  const m = findSnippet(compiled, lineBefore(doc, pos), where, false);
  if (m) {
    const len = lineBefore(doc, pos).length - m.start;
    return snippetAction(pos - len, pos, m.snippet.replacement, m.groups, '');
  }
  if (!ctx || ctx.inText) return null; // plain text: Tab keeps its usual meaning

  const { innerFrom, innerTo } = ctx.range;
  if (inTable(openEnvironments(doc.slice(innerFrom, pos)))) {
    // a bracket that closes on this line comes first, otherwise the next cell
    const lineEnd = doc.indexOf('\n', pos) === -1 ? doc.length : doc.indexOf('\n', pos);
    const jump = tabOutByBrackets(doc.slice(pos, lineEnd));
    if (jump !== null) return moveTo(pos + jump);
    return { kind: 'edit', changes: [{ from: pos, to: pos, insert: ' & ' }], cursor: pos + 3 };
  }
  if (snippetActive) return null; // the editor jumps to the next blank

  const jump = tabOut(doc.slice(pos, innerTo));
  if (jump !== null) return moveTo(pos + jump);

  // Nothing left to jump over: Tab leaves the equation, but only from its end.
  if (doc.slice(pos, innerTo).trim() !== '') return null;
  return leaveEquation(doc, pos, ctx);
}

/** Moves out of the equation: after its closing dollars, or for a display equation on several lines, to the line below it. */
function leaveEquation(doc: string, pos: number, ctx: MathContext): Action {
  const { from, to } = ctx.range;
  if (!ctx.display || !doc.slice(from, to).includes('\n')) return moveTo(to);

  const startIndent = /^\s*/.exec(doc.slice(doc.lastIndexOf('\n', from - 1) + 1, from))![0];
  const endLineEnd = doc.indexOf('\n', to) === -1 ? doc.length : doc.indexOf('\n', to);
  const changes: TextEdit[] = [];

  // Trailing blanks on the line the cursor leaves
  const lineStart = doc.lastIndexOf('\n', pos - 1) + 1;
  const lineEnd = doc.indexOf('\n', pos) === -1 ? doc.length : doc.indexOf('\n', pos);
  const lineText = doc.slice(lineStart, lineEnd);
  const trimmed = lineText.trimEnd();
  let shift = 0;
  if (trimmed !== lineText && lineEnd <= endLineEnd) { changes.push({ from: lineStart + trimmed.length, to: lineEnd, insert: '' }); shift = lineText.length - trimmed.length; }

  let cursor: number;
  if (endLineEnd >= doc.length) {
    changes.push({ from: endLineEnd, to: endLineEnd, insert: '\n' + startIndent });
    cursor = endLineEnd + 1 + startIndent.length;
  } else {
    const nextStart = endLineEnd + 1;
    const nextEnd = doc.indexOf('\n', nextStart) === -1 ? doc.length : doc.indexOf('\n', nextStart);
    if (doc.slice(nextStart, nextEnd).trim() === '') {
      changes.push({ from: nextStart, to: nextEnd, insert: startIndent });
      cursor = nextStart + startIndent.length;
    } else cursor = nextStart;
  }
  return { kind: 'edit', changes, cursor: cursor - shift };
}

/** Shift+Tab: back to the previous opening bracket, or out of the front of the equation. */
export function handleTabBack(state: EditorState): Action | null {
  const sel = state.selection.main;
  if (!sel.empty) return null;
  const doc = state.doc.toString();
  const ctx = mathContextAt(doc, sel.from, findMath(doc));
  if (!ctx || ctx.inText) return null;
  const before = doc.slice(ctx.range.innerFrom, sel.from);
  const back = tabBack(before);
  if (back !== null) return moveTo(ctx.range.innerFrom + back);
  return before.trim() === '' ? moveTo(ctx.range.from) : null;
}

/** The table environment the cursor is in, if it is the kind Enter and Shift+Enter act on. */
function matrixAt(state: EditorState) {
  const sel = state.selection.main;
  const doc = state.doc.toString();
  const ctx = mathContextAt(doc, sel.from, findMath(doc));
  if (!ctx || ctx.inText) return null;
  const inner = doc.slice(ctx.range.innerFrom, ctx.range.innerTo);
  const env = enclosingEnvironment(inner, sel.from - ctx.range.innerFrom);
  if (!env || !inTable([env.name])) return null;
  const base = ctx.range.innerFrom;
  return { doc, sel, from: base + env.from, to: env.to === null ? ctx.range.innerTo : base + env.to };
}

/** Enter inside a matrix or alignment starts a new row, keeping the leading cells (& & …) of the row above. */
export function handleNewRow(state: EditorState): Action | null {
  const m = matrixAt(state);
  if (!m) return null;
  const { doc, sel } = m;
  const lineStart = doc.lastIndexOf('\n', sel.from - 1) + 1;
  const lineText = doc.slice(lineStart, doc.indexOf('\n', sel.from) === -1 ? doc.length : doc.indexOf('\n', sel.from));
  const cells = /(\\begin\{[^]*?\}|\\\\|^)((?:\s|&)+)/.exec(lineText)?.[2].trimStart() ?? '';
  const multiline = doc.slice(m.from, m.to).includes('\n');
  const indent = multiline ? /^[\s>]*/.exec(lineText)![0] : '';
  const insert = multiline ? ` \\\\\n${indent}${cells}` : ` \\\\  ${cells}`;
  return { kind: 'edit', changes: [{ from: sel.from, to: sel.to, insert }], cursor: sel.from + insert.length };
}

/** Shift+Enter inside a matrix leaves it: to the end of the next line, or after \end{…} when that is on it. */
export function handleExitMatrix(state: EditorState): Action | null {
  const m = matrixAt(state);
  if (!m) return null;
  const { doc, sel } = m;
  if (!doc.slice(m.from, m.to).includes('\n')) return moveTo(m.to);
  const lineEnd = doc.indexOf('\n', sel.from);
  if (lineEnd === -1) return moveTo(doc.length);
  const nextStart = lineEnd + 1;
  const nextEnd = doc.indexOf('\n', nextStart) === -1 ? doc.length : doc.indexOf('\n', nextStart);
  const end = /\\end\{([^}]*)\}/.exec(doc.slice(nextStart, nextEnd));
  return moveTo(end ? nextStart + end.index + end[0].length : nextEnd);
}

export { templateSafe };
