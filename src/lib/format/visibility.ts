/**
 * Which markdown syntax shows in a note. One module owns the answer.
 *
 * Normal mode: syntax is never visible. The only reveal-on-cursor exception is math (LaTeX is not markdown), plus the
 * nodes marked 'editor' below, which stay until each has its own editor (see docs/adr/0001-syntax-visibility.md).
 * Source mode: the whole note is raw; nothing is hidden or drawn.
 *
 * The pure core is `hiddenMarks(state, from, to, math)`; the plugin, the arrow keys, Backspace and copy are built on it.
 */
import { syntaxTree } from '@codemirror/language';
import { StateEffect, StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { MathRange } from '../latex/mathmode';
import { headingIsEmpty } from './marks';

// ---------- mode ----------

export const setSourceMode = StateEffect.define<boolean>();

/** True while the note is shown as raw markdown. Per editor, so per window; it is not saved. */
export const sourceMode = StateField.define<boolean>({
  create: () => false,
  update: (v, tr) => { for (const e of tr.effects) if (e.is(setSourceMode)) return e.value; return v; }
});

export const inSourceMode = (state: EditorState) => state.field(sourceMode, false) === true;

export const toggleSourceMode = (view: EditorView) => {
  view.dispatch({ effects: setSourceMode.of(!inSourceMode(view.state)) });
  return true;
};

// ---------- policy: every node the markdown parser can make ----------

/**
 * - `content`: the writer's own text (or a container of it); nothing to hide.
 * - `hidden`: syntax that never shows in normal mode (hidden outright, or drawn as a widget in its place).
 * - `editor`: syntax that still shows while the cursor is in it, until a dedicated editor replaces that (tables, links, code fences).
 */
export type Policy = 'content' | 'hidden' | 'editor';

export const NODE_POLICY: Record<string, Policy> = {
  Document: 'content', Paragraph: 'content', Blockquote: 'content', BulletList: 'content', OrderedList: 'content', ListItem: 'content',
  ATXHeading1: 'content', ATXHeading2: 'content', ATXHeading3: 'content', ATXHeading4: 'content', ATXHeading5: 'content', ATXHeading6: 'content',
  SetextHeading1: 'content', SetextHeading2: 'content', Emphasis: 'content', StrongEmphasis: 'content', Strikethrough: 'content',
  InlineCode: 'content', CodeText: 'content', CodeBlock: 'content', FencedCode: 'content', Link: 'content', Image: 'hidden', Task: 'content',
  Entity: 'content', HTMLBlock: 'content', HTMLTag: 'content', Comment: 'content', CommentBlock: 'content', ProcessingInstruction: 'content',
  ProcessingInstructionBlock: 'content', LinkReference: 'content', Autolink: 'content', HardBreak: 'content',
  HorizontalRule: 'hidden',
  HeaderMark: 'hidden', EmphasisMark: 'hidden', StrikethroughMark: 'hidden', CodeMark: 'hidden', QuoteMark: 'hidden', ListMark: 'hidden',
  TaskMarker: 'hidden', Escape: 'hidden',
  LinkMark: 'editor', URL: 'editor', LinkTitle: 'editor', LinkLabel: 'editor', CodeInfo: 'editor',
  Table: 'editor', TableHeader: 'editor', TableRow: 'editor', TableCell: 'editor', TableDelimiter: 'editor'
};

// ---------- the pure core ----------

/** One run of syntax characters that does not show. `collapse` says its whole line goes with it. */
export type Hidden = { from: number; to: number; node: string; collapse?: 'rule' | 'line'; /** The span the mark belongs to (an emphasis's opening and closing marks share one). */ owner?: { from: number; to: number } };

const within = (math: MathRange[], from: number, to: number) => math.some((m) => from >= m.from && to <= m.to);

/** The marks hidden in [from, to] in normal mode (headings, emphasis, strike, inline code, escapes, autolink brackets, rules). */
export function hiddenMarks(state: EditorState, from: number, to: number, math: MathRange[]): Hidden[] {
  const out: Hidden[] = [];
  syntaxTree(state).iterate({
    from, to,
    enter: (n) => {
      const name = n.name, parent = n.node.parent?.name ?? '';
      if (within(math, n.from, n.to)) return false; // (an underscore inside math is not emphasis)
      if (name === 'HorizontalRule') { out.push({ from: n.from, to: n.to, node: name, collapse: 'rule' }); return false; }
      if (name === 'HeaderMark') {
        if (parent.startsWith('Setext')) { out.push({ from: n.from, to: n.to, node: name, collapse: 'line' }); return; }
        if (headingIsEmpty(state.doc.lineAt(n.from).text)) return; // (nothing to make a heading of yet)
        out.push({ from: n.from, to: state.doc.sliceString(n.to, n.to + 1) === ' ' ? n.to + 1 : n.to, node: name });
      } else if (name === 'EmphasisMark' || name === 'StrikethroughMark' || (name === 'CodeMark' && parent === 'InlineCode')) {
        const o = n.node.parent;
        out.push({ from: n.from, to: n.to, node: name, owner: o ? { from: o.from, to: o.to } : undefined });
      } else if (name === 'Escape') {
        out.push({ from: n.from, to: n.from + 1, node: name }); // the backslash; the escaped character stays
      } else if (name === 'LinkMark' && parent === 'Autolink') {
        out.push({ from: n.from, to: n.to, node: name });
      }
    }
  });
  return out;
}

/** The decorations for those marks. */
export function markDecorations(hidden: Hidden[], state: EditorState): Range<Decoration>[] {
  const out: Range<Decoration>[] = [];
  for (const h of hidden) {
    const line = state.doc.lineAt(h.from);
    if (h.collapse === 'rule') out.push(Decoration.line({ class: 'cm-hr' }).range(line.from));
    if (h.collapse === 'line') out.push(Decoration.line({ class: 'cm-collapsed' }).range(line.from));
    out.push(Decoration.replace({}).range(h.from, h.to));
  }
  return out;
}

// ---------- the plugin ----------

/** Hides the marks of normal mode, and makes the cursor jump over them. Does nothing in source mode. */
export const syntaxVisibility = (math: (state: EditorState) => MathRange[]) => ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(readonly view: EditorView) { this.decorations = this.build(view); }
    /** The composition is over: redo the marks that were left to follow the edit. */
    composed() { setTimeout(() => { this.decorations = this.build(this.view); this.view.dispatch({}); }, 0); }
    update(u: ViewUpdate) {
      const modeChanged = u.transactions.some((t) => t.effects.some((e) => e.is(setSourceMode)));
      // While a composition (IME) is open, rebuilding could interrupt it: the old marks just follow the edit, and it is redone when it ends.
      if (u.view.composing && !modeChanged) { this.decorations = this.decorations.map(u.changes); return; }
      if (u.docChanged || u.viewportChanged || modeChanged ) this.decorations = this.build(u.view);
    }
    build(view: EditorView): DecorationSet {
      const { state } = view;
      if (inSourceMode(state)) return Decoration.none;
      const out: Range<Decoration>[] = [];
      for (const { from, to } of view.visibleRanges) out.push(...markDecorations(hiddenMarks(state, from, to, math(state)), state));
      return Decoration.set(out, true);
    }
  },
  { decorations: (v) => v.decorations, eventHandlers: { compositionend() { (this as unknown as { composed(): void }).composed(); } }, provide: (p) => EditorView.atomicRanges.of((view) => view.plugin(p)?.decorations ?? Decoration.none) }
);
