/**
 * Word-style editing commands for a Markdown note: bold, lists, colors, alignment, tables…
 * Each takes the editor state and returns the transaction to apply (or null when there is nothing to do),
 * so they can be tested without an editor on screen.
 */
import { syntaxTree } from '@codemirror/language';
import { ChangeSet, EditorSelection, type ChangeSpec, type EditorState, type TransactionSpec } from '@codemirror/state';
import { findMath } from '../latex/mathmode';
import { newFigureText } from '../figure';
import { newSketchText } from '../sketch';
import { effectiveAlign, inlineAt, isImageLine, lineAlign, parseStyle, styleString, type Align, type SimpleTag } from './inline';

export type Spec = TransactionSpec | null;
type Piece = { from: number; to: number };

// ---------- lines and their block markers ----------

/** Leading indent, then one block marker: heading, bullet (with optional checkbox), number or quote. */
const BLOCK = /^(\s*)(?:(#{1,6})\s+|([-*+])\s+(\[[ xX]\]\s+)?|(\d+)[.)]\s+|(>)\s?)?/;

export type Block = 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'bullet' | 'check' | 'number' | 'quote';

export function blockOf(text: string): { kind: Block; indent: string; markerLength: number } {
  const m = BLOCK.exec(text)!;
  let kind: Block = 'p';
  if (m[2]) kind = `h${m[2].length}` as Block;
  else if (m[3]) kind = m[4] ? 'check' : 'bullet';
  else if (m[5]) kind = 'number';
  else if (m[6]) kind = 'quote';
  return { kind, indent: m[1], markerLength: m[0].length - m[1].length };
}

/** The lines the selection touches (each once). */
function linesOf(state: EditorState) {
  const seen = new Set<number>();
  const out: { from: number; to: number; text: string; number: number }[] = [];
  for (const r of state.selection.ranges) {
    const first = state.doc.lineAt(r.from).number;
    const last = state.doc.lineAt(r.to).number;
    for (let n = first; n <= last; n++) {
      if (seen.has(n)) continue;
      seen.add(n);
      const l = state.doc.line(n);
      out.push({ from: l.from, to: l.to, text: l.text, number: n });
    }
  }
  return out;
}

/**
 * The pieces of text a character-level command acts on: the selection cut at line breaks, without the
 * list/heading marker at the start of a line or the alignment comment at its end. An empty selection means the word under the cursor.
 */
function pieces(state: EditorState): Piece[] {
  const out: Piece[] = [];
  for (const r of state.selection.ranges) {
    if (r.empty) {
      const w = state.wordAt(r.head);
      if (w) out.push({ from: w.from, to: w.to });
      continue;
    }
    const first = state.doc.lineAt(r.from).number;
    const last = state.doc.lineAt(r.to).number;
    for (let n = first; n <= last; n++) {
      const l = state.doc.line(n);
      const start = Math.max(r.from, l.from + blockOf(l.text).indent.length + blockOf(l.text).markerLength);
      const end = Math.min(r.to, l.from + lineAlign(l.text).from);
      if (start < end && l.text.trim()) out.push({ from: start, to: end });
    }
  }
  return out;
}

/** Applies changes and keeps the selection around the same text. */
function withChanges(state: EditorState, changes: ChangeSpec[]): Spec {
  if (!changes.length) return null;
  const cs = ChangeSet.of(changes, state.doc.length);
  return {
    changes: cs,
    selection: EditorSelection.create(state.selection.ranges.map((r) => r.empty ? EditorSelection.cursor(cs.mapPos(r.head, 1)) : EditorSelection.range(cs.mapPos(r.anchor, r.anchor <= r.head ? 1 : -1), cs.mapPos(r.head, r.anchor <= r.head ? -1 : 1)))),
    scrollIntoView: true,
    userEvent: 'input.format'
  };
}

// ---------- bold, italic, underline, strikethrough ----------

const countBack = (s: string, ch: string) => { let n = 0; while (n < s.length && s[s.length - 1 - n] === ch) n++; return n; };
const countFwd = (s: string, ch: string) => { let n = 0; while (n < s.length && s[n] === ch) n++; return n; };

/** Where the cursor goes to step out of a mark it is at the end of, or null when it is not (so the shortcut unmarks the word instead). */
function leaveMark(state: EditorState, ps: Piece[], close: string, present: (before: string, after: string) => number): Spec | null {
  const r = state.selection.main;
  if (!r.empty || state.selection.ranges.length !== 1 || ps.length !== 1 || ps[0].to !== r.head) return null;
  const line = state.doc.lineAt(r.head), before = line.text.slice(0, ps[0].from - line.from), after = line.text.slice(r.head - line.from);
  if (!present(before, after) || !after.startsWith(close)) return null;
  return { selection: { anchor: r.head + close.length }, userEvent: 'select' };
}

/** Toggles a marker around the selection (or the word at the cursor). `*` is bold with 2 and italic with 1. */
function toggleMarker(state: EditorState, open: string, close: string, present: (before: string, after: string) => number): Spec {
  const ps = pieces(state);
  if (!ps.length) {
    // nothing selected and no word: leave an empty pair to type into
    const r = state.selection.main;
    return { changes: { from: r.from, insert: open + close }, selection: { anchor: r.from + open.length }, userEvent: 'input.format' };
  }
  // At the end of text that is already marked (the cursor just before the closing marker), the shortcut steps out of it, as in a word processor, to carry on typing plain text.
  const exit = leaveMark(state, ps, close, present);
  if (exit) return exit;
  // switch off only if every piece already has it
  const all = ps.every((p) => {
    const line = state.doc.lineAt(p.from);
    return present(line.text.slice(0, p.from - line.from), line.text.slice(p.to - line.from)) > 0;
  });
  const changes: ChangeSpec[] = [];
  for (const p of ps) {
    const line = state.doc.lineAt(p.from);
    const before = line.text.slice(0, p.from - line.from);
    const after = line.text.slice(p.to - line.from);
    const strip = present(before, after);
    if (all) {
      changes.push({ from: p.from - strip, to: p.from, insert: '' }, { from: p.to, to: p.to + strip, insert: '' });
    } else if (strip === 0) {
      changes.push({ from: p.from, insert: open }, { from: p.to, insert: close });
    }
  }
  return withChanges(state, changes);
}

export const toggleBold = (s: EditorState) =>
  toggleMarker(s, '**', '**', (b, a) => (Math.min(countBack(b, '*'), countFwd(a, '*')) >= 2 ? 2 : 0));
export const toggleItalic = (s: EditorState) =>
  toggleMarker(s, '*', '*', (b, a) => (Math.min(countBack(b, '*'), countFwd(a, '*')) % 2 === 1 ? 1 : 0));
export const toggleStrike = (s: EditorState) =>
  toggleMarker(s, '~~', '~~', (b, a) => (b.endsWith('~~') && a.startsWith('~~') ? 2 : 0));

/** Toggles one of the attribute-less tags (<u>, <sup>, <sub>) around the selection. */
function toggleTag(state: EditorState, tag: SimpleTag): Spec {
  const open = `<${tag}>`, close = `</${tag}>`;
  const ps = pieces(state);
  if (!ps.length) return toggleMarker(state, open, close, () => 0);
  const has = (p: Piece) => {
    const line = state.doc.lineAt(p.from);
    return line.text.slice(0, p.from - line.from).endsWith(open) && line.text.slice(p.to - line.from).startsWith(close);
  };
  const exit = leaveMark(state, ps, close, (b, a) => (b.endsWith(open) && a.startsWith(close) ? 1 : 0));
  if (exit) return exit;
  const all = ps.every(has);
  const changes: ChangeSpec[] = [];
  for (const p of ps) {
    if (all) changes.push({ from: p.from - open.length, to: p.from, insert: '' }, { from: p.to, to: p.to + close.length, insert: '' });
    else if (!has(p)) changes.push({ from: p.from, insert: open }, { from: p.to, insert: close });
  }
  return withChanges(state, changes);
}
export const toggleUnderline = (s: EditorState) => toggleTag(s, 'u');
export const toggleSup = (s: EditorState) => toggleTag(s, 'sup');
export const toggleSub = (s: EditorState) => toggleTag(s, 'sub');
export const toggleCode = (s: EditorState) =>
  toggleMarker(s, '`', '`', (b, a) => (b.endsWith('`') && a.startsWith('`') ? 1 : 0));

// ---------- color, highlight, font, size ----------

const OPEN_SPAN = /<span style="([^"]*)">$/;

/** Sets (or with null, clears) one CSS property on the selected text, using a <span style> around it. */
export function setStyle(state: EditorState, prop: string, value: string | null): Spec {
  const ps = pieces(state);
  const changes: ChangeSpec[] = [];
  for (const p of ps) {
    const line = state.doc.lineAt(p.from);
    const before = line.text.slice(0, p.from - line.from);
    const after = line.text.slice(p.to - line.from);
    const open = OPEN_SPAN.exec(before);
    if (open && after.startsWith('</span>')) {
      const map = parseStyle(open[1]);
      if (value === null) map.delete(prop);
      else map.set(prop, value);
      const openFrom = p.from - open[0].length;
      if (map.size === 0) changes.push({ from: openFrom, to: p.from, insert: '' }, { from: p.to, to: p.to + 7, insert: '' });
      else changes.push({ from: openFrom, to: p.from, insert: `<span style="${styleString(map)}">` });
    } else if (value !== null) {
      changes.push({ from: p.from, insert: `<span style="${prop}:${value}">` }, { from: p.to, insert: '</span>' });
    }
  }
  return withChanges(state, changes);
}

// ---------- block formatting ----------

export function setBlock(state: EditorState, kind: Block): Spec {
  const lines = linesOf(state).filter((l, _, all) => l.text.trim() || all.length === 1);
  if (!lines.length) return null;
  const same = kind !== 'p' && lines.every((l) => blockOf(l.text).kind === kind);
  const target: Block = same ? 'p' : kind;
  const changes: ChangeSpec[] = [];
  let n = 0;
  for (const l of lines) {
    const b = blockOf(l.text);
    let marker = '';
    if (target.startsWith('h')) marker = '#'.repeat(Number(target[1])) + ' ';
    else if (target === 'bullet') marker = '- ';
    else if (target === 'check') marker = '- [ ] ';
    else if (target === 'number') marker = `${++n}. `;
    else if (target === 'quote') marker = '> ';
    const keepIndent = target === 'p' || target.startsWith('h') || target === 'quote' ? '' : b.indent;
    changes.push({ from: l.from, to: l.from + b.indent.length + b.markerLength, insert: keepIndent + marker });
  }
  return withChanges(state, changes);
}

/** The marker character that tells bullet lists apart: `-` dots, `*` stars, `+` dashes (all are plain Markdown bullets). */
export type Bullet = '-' | '*' | '+';

/** Turns the selected lines into a bulleted list with this marker (checklists are left as they are). */
export function setBullet(state: EditorState, marker: Bullet): Spec {
  const changes: ChangeSpec[] = [];
  for (const l of linesOf(state)) {
    const b = blockOf(l.text);
    if (b.kind === 'check') continue;
    const from = l.from + b.indent.length;
    if (b.kind === 'bullet') changes.push({ from, to: from + 1, insert: marker });
    else changes.push({ from: l.from, to: from + b.markerLength, insert: `${b.indent}${marker} ` });
  }
  return withChanges(state, changes);
}

/** The delimiter that tells numbered lists apart: `1.` or `1)`. */
export type Delimiter = '.' | ')';

/** Turns the selected lines into a numbered list with this delimiter (they are counted from 1). */
export function setNumbered(state: EditorState, delim: Delimiter): Spec {
  const changes: ChangeSpec[] = [];
  let n = 0;
  for (const l of linesOf(state)) {
    const b = blockOf(l.text);
    if (b.kind === 'check') continue;
    const from = l.from + b.indent.length;
    if (b.kind === 'number') {
      const digits = /^\d+/.exec(l.text.slice(b.indent.length))![0].length;
      changes.push({ from: from + digits, to: from + digits + 1, insert: delim });
    } else changes.push({ from: l.from, to: from + b.markerLength, insert: `${b.indent}${++n}${delim} ` });
  }
  return withChanges(state, changes);
}

/** Makes list items one level deeper (dir = 1) or shallower (dir = -1). */
export function indentList(state: EditorState, dir: 1 | -1): Spec {
  const changes: ChangeSpec[] = [];
  for (const l of linesOf(state)) {
    const b = blockOf(l.text);
    if (b.kind !== 'bullet' && b.kind !== 'check' && b.kind !== 'number') continue;
    const width = b.kind === 'number' ? Math.max(3, b.markerLength) : 2;
    if (dir === 1) changes.push({ from: l.from, insert: ' '.repeat(width) });
    else {
      const remove = Math.min(width, b.indent.length);
      if (remove) changes.push({ from: l.from, to: l.from + remove, insert: '' });
    }
  }
  return withChanges(state, changes);
}

/** One press of Tab on an ordinary line: two em spaces (wide, and unlike four plain spaces they never turn the line into a code block). */
export const TAB = '\u2003\u2003';

/** Indents (dir = 1) or outdents (dir = -1) the selected ordinary lines. Null inside a code block, or when there is nothing to remove. */
export function indentText(state: EditorState, dir: 1 | -1): Spec {
  const tree = syntaxTree(state);
  const changes: ChangeSpec[] = [];
  for (const l of linesOf(state)) {
    if (/CodeBlock|FencedCode|CodeText/.test(tree.resolveInner(l.from, 1).name)) return null;
    if (dir === 1) changes.push({ from: l.from, insert: TAB });
    else {
      const lead = /^\u2003{1,2}/.exec(l.text);
      if (lead) changes.push({ from: l.from, to: l.from + lead[0].length, insert: '' });
    }
  }
  return withChanges(state, changes);
}

export function setAlign(state: EditorState, align: Align): Spec {
  const changes: ChangeSpec[] = [];
  const lines = linesOf(state);
  for (const l of lines) {
    if (!l.text.trim() && lines.length > 1) continue;
    const { from } = lineAlign(l.text);
    if (effectiveAlign(l.text) === align) continue;
    // left is the default, except for a line of pictures, which is centered unless it says left
    const comment = align === 'left' && !isImageLine(l.text) ? '' : `${l.text.slice(0, from).trim() ? ' ' : ''}<!--${align}-->`;
    changes.push({ from: l.from + from, to: l.to, insert: comment });
  }
  return withChanges(state, changes);
}

/** Removes bold, italic, underline, strikethrough, colors, fonts and alignment from the selection (or the current line). */
export function clearFormatting(state: EditorState): Spec {
  const math = findMath(state.doc.toString());
  const changes: ChangeSpec[] = [];
  const ranges = state.selection.ranges.map((r) => (r.empty ? { from: state.doc.lineAt(r.head).from, to: state.doc.lineAt(r.head).to } : { from: r.from, to: r.to }));
  for (const r of ranges) {
    const text = state.doc.sliceString(r.from, r.to);
    for (const m of text.matchAll(/<\/?(?:u|sup|sub)>|<\/?span[^>]*>|\*{1,3}|~~|\s*<!--(?:left|center|right|justify)-->/g)) {
      const at = r.from + m.index!;
      if (math.some((x) => at >= x.from && at < x.to)) continue; // a * inside a formula is a multiplication
      if (changes.some((c) => (c as { from: number }).from === at)) continue;
      changes.push({ from: at, to: at + m[0].length, insert: '' });
    }
  }
  return withChanges(state, changes);
}

// ---------- links, tables, images ----------

export function insertLink(state: EditorState, url: string): Spec {
  const r = state.selection.main;
  const text = r.empty ? url : state.doc.sliceString(r.from, r.to);
  const insert = `[${text}](${url})`;
  return { changes: { from: r.from, to: r.to, insert }, selection: { anchor: r.from + 1, head: r.from + 1 + text.length }, userEvent: 'input.format' };
}

export function insertImage(state: EditorState, src: string, alt = 'image'): Spec {
  const r = state.selection.main;
  const insert = `![${alt}](${src})`;
  return { changes: { from: r.from, to: r.to, insert }, selection: { anchor: r.from + insert.length }, userEvent: 'input.paste' };
}

/** Several blocks of text (such as the pictures of an imported PDF) as their own paragraphs, after the line the cursor is on. */
export function insertBlocks(state: EditorState, text: string): Spec {
  const line = state.doc.lineAt(state.selection.main.to);
  const at = line.text.trim() ? line.to : line.from;
  // one blank line before and after: the text ends in its own, unless the note already goes on with a line break
  const insert = (line.text.trim() ? '\n\n' : '') + text.trimEnd() + (state.doc.sliceString(at, at + 1) === '\n' ? '' : '\n\n');
  return { changes: { from: at, to: at, insert }, selection: { anchor: at + insert.length }, userEvent: 'input.paste' };
}

/** A code block with the cursor inside it. */
export function insertCodeBlock(state: EditorState): Spec {
  const spec = insertBlocks(state, '```\n\n```') as { changes: { from: number; insert: string } };
  return { ...spec, selection: { anchor: spec.changes.from + spec.changes.insert.indexOf('```\n') + 4 } };
}

/** A horizontal dividing line. */
export const insertDivider = (state: EditorState): Spec => insertBlocks(state, '---');

/** A starter figure (see `figure.ts`) as its own block. */
export const insertFigure = (state: EditorState): Spec => insertBlocks(state, newFigureText());

/** An empty sketch (see `sketch.ts`) as its own block. */
export const insertSketch = (state: EditorState): Spec => insertBlocks(state, newSketchText());

/** A Markdown table with a header row; the cursor lands in the first header cell. */
export function insertTable(state: EditorState, rows: number, cols: number): Spec {
  const r = state.selection.main;
  const line = state.doc.lineAt(r.from);
  const row = (cell: (i: number) => string) => '|' + Array.from({ length: cols }, (_, i) => ` ${cell(i)} |`).join('');
  const lines = [row((i) => `Column ${i + 1}`), row(() => '---'), ...Array.from({ length: Math.max(1, rows - 1) }, () => row(() => ' '))];
  // a table must start its own paragraph
  const lead = line.text.trim() && r.from > line.from ? '\n\n' : line.text.trim() ? '' : '';
  const insert = lead + lines.join('\n') + '\n';
  const cursor = r.from + lead.length + 2;
  return { changes: { from: r.from, to: r.to, insert }, selection: { anchor: cursor, head: cursor + 'Column 1'.length }, userEvent: 'input.format' };
}

const isTableLine = (s: string) => /^\s*\|.*\|\s*$/.test(s);

/** Tab / Shift+Tab inside a table: the next or previous cell, adding a row at the end. */
export function moveInTable(state: EditorState, dir: 1 | -1): Spec {
  const pos = state.selection.main.head;
  const line = state.doc.lineAt(pos);
  if (!isTableLine(line.text)) return null;
  const pipes = [...line.text.matchAll(/(?<!\\)\|/g)].map((m) => line.from + m.index!);
  const cells = pipes.slice(0, -1).map((p, i) => ({ from: p + 1, to: pipes[i + 1] }));
  const at = cells.findIndex((c) => pos >= c.from && pos <= c.to);
  const select = (c: { from: number; to: number }): Spec => {
    const text = state.doc.sliceString(c.from, c.to);
    const lead = text.length - text.trimStart().length;
    return { selection: { anchor: c.from + (text.trim() ? lead : Math.min(1, text.length)), head: c.from + (text.trim() ? text.trimEnd().length : Math.min(1, text.length)) }, scrollIntoView: true };
  };
  const rowCells = (ln: { from: number; text: string }) => {
    const ps = [...ln.text.matchAll(/(?<!\\)\|/g)].map((m) => ln.from + m.index!);
    return ps.slice(0, -1).map((p, i) => ({ from: p + 1, to: ps[i + 1] }));
  };
  const skipRule = (n: number, step: 1 | -1) => {
    let k = n;
    while (k >= 1 && k <= state.doc.lines && /^\s*\|[\s:|-]+\|\s*$/.test(state.doc.line(k).text) && /-/.test(state.doc.line(k).text)) k += step;
    return k;
  };
  if (dir === 1) {
    if (at >= 0 && at + 1 < cells.length) return select(cells[at + 1]);
    const next = skipRule(line.number + 1, 1);
    if (next <= state.doc.lines && isTableLine(state.doc.line(next).text)) return select(rowCells(state.doc.line(next))[0]);
    // past the last cell: a new row
    const blank = '|' + ' '.repeat(0) + cells.map(() => '  |').join('');
    return { changes: { from: line.to, insert: '\n' + blank }, selection: { anchor: line.to + 3 }, scrollIntoView: true, userEvent: 'input.format' };
  }
  if (at > 0) return select(cells[at - 1]);
  const prev = skipRule(line.number - 1, -1);
  if (prev >= 1 && isTableLine(state.doc.line(prev).text)) {
    const cs = rowCells(state.doc.line(prev));
    return select(cs[cs.length - 1]);
  }
  return null;
}

// ---------- what is switched on at the cursor (for the toolbar) ----------

export type Active = {
  bullet: Bullet | null;
  numbered: Delimiter | null;
  bold: boolean; italic: boolean; strike: boolean; underline: boolean; code: boolean; sup: boolean; sub: boolean;
  block: Block; align: Align;
  color: string | null; background: string | null; size: string | null; font: string | null;
};

export function activeFormats(state: EditorState): Active {
  const r = state.selection.main;
  const line = state.doc.lineAt(r.head);
  const names = new Set<string>();
  const tree = syntaxTree(state);
  for (let n: { name: string; parent: unknown } | null = tree.resolveInner(Math.max(r.from, line.from), 1); n; n = n.parent as typeof n) names.add(n.name);
  const offset = Math.max(0, Math.min(r.head, line.to) - line.from);
  const here = inlineAt(line.text, offset);
  const block = blockOf(line.text);
  return {
    numbered: block.kind === 'number' ? (/^\d+([.)])/.exec(line.text.slice(block.indent.length))![1] as Delimiter) : null,
    bullet: block.kind === 'bullet' ? (line.text[block.indent.length] as Bullet) : null,
    bold: names.has('StrongEmphasis'),
    italic: names.has('Emphasis'),
    strike: names.has('Strikethrough'),
    underline: here.tags.has('u'),
    code: names.has('InlineCode'),
    sup: here.tags.has('sup'),
    sub: here.tags.has('sub'),
    block: block.kind,
    align: effectiveAlign(line.text),
    color: here.style.get('color') ?? null,
    background: here.style.get('background-color') ?? null,
    size: here.style.get('font-size') ?? null,
    font: here.style.get('font-family') ?? null
  };
}

// ---------- font size steps (Ctrl+Shift+> / <) ----------

export const FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48];
export const DEFAULT_SIZE = 16;

/** One step bigger (dir = 1) or smaller (dir = -1) along the usual Word sizes. */
export function stepSize(state: EditorState, dir: 1 | -1): Spec {
  const current = parseInt(activeFormats(state).size ?? '', 10) || DEFAULT_SIZE;
  const next = dir === 1 ? FONT_SIZES.find((s) => s > current) : [...FONT_SIZES].reverse().find((s) => s < current);
  return next === undefined ? null : setStyle(state, 'font-size', next === DEFAULT_SIZE ? null : `${next}px`);
}
