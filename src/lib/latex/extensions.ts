// Adapted from Obsidian Latex Suite (MIT, Copyright (c) 2022 artisticat1). See THIRD_PARTY_NOTICES.md.
import { closeBrackets, closeBracketsKeymap, hasNextSnippetField, snippet } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { GFM } from '@lezer/markdown';
import { dormantWidgets, type DormantActions } from '../modules/dormantfield';
import { noteSnippets } from './snippets';
import { richText } from '../format/live';
import type { NoteImages } from '../format/image';
import { focusState, touchesSelection, trackFocus } from '../format/focus';
import { blockNavigation } from '../format/blocknav';
import { deletionKeys } from '../format/deletion';
import { clipboardHandlers } from '../format/clipboard';
import { inSourceMode, sourceMode, syntaxVisibility } from '../format/visibility';
import { HighlightStyle, LanguageDescription, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { Compartment, EditorState, Prec, StateField, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, keymap, placeholder, showTooltip, tooltips, type DecorationSet, type Tooltip } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import katex from 'katex';
import 'katex/contrib/mhchem';
import { enlargeChanges, handleExitMatrix, handleNewRow, handleTab, handleTabBack, handleTyped, type Action, type Compiled } from './input';
import { highlightLatex } from './highlight';
import { tableField } from '../format/table';
import { findMath, mathContextAt, type MathRange } from './mathmode';

// ---------- typesetting ----------

const cache = new Map<string, string>();

/** KaTeX output for one formula, remembered so redrawing the note does not re-typeset everything. */
export function renderMath(src: string, display: boolean): string {
  const key = (display ? 'D' : 'I') + src;
  let html = cache.get(key);
  if (html === undefined) {
    html = katex.renderToString(src, { displayMode: display, throwOnError: false, strict: false, trust: false });
    cache.set(key, html);
    if (cache.size > 400) cache.delete(cache.keys().next().value!);
  }
  return html;
}

// ---------- where the math is ----------

/** The math ranges of the note, recomputed when the text changes. */
const mathRanges = StateField.define<MathRange[]>({
  create: (state) => findMath(state.doc.toString()),
  update: (ranges, tr) => (tr.docChanged ? findMath(tr.state.doc.toString()) : ranges)
});


// ---------- live rendering ----------

class MathWidget extends WidgetType {
  constructor(readonly src: string, readonly display: boolean, readonly block: boolean) { super(); }
  eq(o: MathWidget) { return o.src === this.src && o.display === this.display && o.block === this.block; }
  toDOM(view: EditorView) {
    const el = document.createElement(this.block ? 'div' : 'span');
    el.className = `cm-math-rendered${this.display ? ' cm-math-display' : ''}`;
    el.innerHTML = this.src.trim() ? renderMath(this.src, this.display) : '<span class="cm-math-empty">∅</span>';
    // Clicking a rendered formula puts the cursor inside it, which shows its source again.
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const at = view.posAtDOM(el);
      view.dispatch({ selection: { anchor: at + (this.display ? 2 : 1) } });
      view.focus();
    });
    // The formula's height settles after it is drawn (fonts load late); tell the editor so the lines below do not overlap it.
    if (this.block) {
      const ro = new ResizeObserver(() => view.requestMeasure());
      ro.observe(el);
      (el as any)._ro = ro;
    }
    return el;
  }
  destroy(el: HTMLElement) { (el as any)._ro?.disconnect(); }
  ignoreEvent() { return true; }
}

/** Formulas the cursor is not in turn into typeset math; the one being edited shows its source. */
const liveMath = StateField.define<DecorationSet>({
  create: (state) => buildMath(state),
  update: (deco, tr) => (tr.docChanged || tr.selection || tr.startState.field(focusState) !== tr.state.field(focusState) || inSourceMode(tr.startState) !== inSourceMode(tr.state) || tr.startState.field(mathRanges) !== tr.state.field(mathRanges) ? buildMath(tr.state) : deco),
  provide: (f) => EditorView.decorations.from(f)
});

function buildMath(state: EditorState): DecorationSet {
  const out: Range<Decoration>[] = [];
  for (const r of state.field(mathRanges)) {
    const src = state.doc.sliceString(r.innerFrom, r.innerTo);
    if (inSourceMode(state) || touchesSelection(state, r.from, r.to)) {
      out.push(Decoration.mark({ class: r.display ? 'cm-math-src cm-math-src-display' : 'cm-math-src' }).range(r.from, r.to));
      for (const t of highlightLatex(src)) out.push(Decoration.mark({ class: `cm-tx-${t.kind}` }).range(r.innerFrom + t.from, r.innerFrom + t.to));
      continue;
    }
    // A display formula that fills its lines becomes a block; otherwise it is drawn inline in its line.
    const whole = state.doc.lineAt(r.from).from === r.from && state.doc.lineAt(r.to).to === r.to;
    const block = r.display && whole;
    out.push(Decoration.replace({ widget: new MathWidget(src, r.display, block), block }).range(r.from, r.to));
  }
  return Decoration.set(out, true);
}

/** The webview sometimes leaves formulas painted where the old text was when one switches between source and typeset; this repaints the text. */
const repaintMath = EditorView.updateListener.of((u) => {
  if (u.state.field(liveMath) === u.startState.field(liveMath)) return;
  const el = u.view.contentDOM;
  // (a brief word-spacing change, not a compositing layer, which would paint over the preview popup)
  requestAnimationFrame(() => {
    el.style.wordSpacing = '0.001px';
    requestAnimationFrame(() => { el.style.wordSpacing = ''; });
  });
});

// ---------- the preview popup while typing math ----------

const mathPopup = StateField.define<Tooltip | null>({
  create: () => null,
  update(_, tr) {
    const state = tr.state;
    const pos = state.selection.main.head;
    const ctx = mathContextAt(state.doc.toString(), pos, state.field(mathRanges));
    if (!ctx) return null;
    const src = state.doc.sliceString(ctx.range.innerFrom, ctx.range.innerTo);
    if (!src.trim()) return null;
    return {
      // Under the whole formula, not at the cursor, so a multi-line one is not covered by its own preview.
      pos: ctx.range.to,
      above: false,
      arrow: false,
      create: (view) => {
        const dom = document.createElement('div');
        dom.className = 'cm-math-popup';
        dom.innerHTML = renderMath(src, true);
        return {
          dom,
          // Placed against the whole formula (its first line to its last), so that above or below it, the preview never lies over its own source.
          getCoords: (p: number) => {
            const r = view.state.field(mathRanges).find((x) => p >= x.from && p <= x.to);
            const a = view.coordsAtPos(r ? r.from : p), b = view.coordsAtPos(r ? r.to : p);
            return a && b ? { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) } : (a ?? b ?? { left: 0, right: 0, top: 0, bottom: 0 });
          }
        };
      }
    };
  },
  provide: (f) => showTooltip.from(f)
});

// ---------- markdown that renders as you type ----------

/** The parser for the language named on a code block's fence; each is loaded when first needed. A block with no name, or an unknown one, stays plain. */
export const codeLanguage = (info: string) => {
  const first = info.trim().split(/\s+/)[0].toLowerCase();
  const name = ({ matlab: 'octave' } as Record<string, string>)[first] ?? first; // (MATLAB code reads as Octave)
  return name ? LanguageDescription.matchLanguageName(languages, name, true) : null;
};

/** Code colors, drawn from the theme's own colors so every theme has them. */
const codeStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword, tags.definitionKeyword], color: 'var(--accent2)' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: 'color-mix(in srgb, var(--accent) 45%, #5fd49a)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'color-mix(in srgb, var(--danger) 65%, #ffb86b)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName], color: 'var(--accent)' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'color-mix(in srgb, var(--accent2) 55%, var(--text))' },
  { tag: [tags.propertyName, tags.attributeName], color: 'color-mix(in srgb, var(--accent) 60%, var(--text))' },
  { tag: [tags.operator, tags.punctuation, tags.separator, tags.bracket], color: 'color-mix(in srgb, var(--text) 70%, var(--muted))' },
  { tag: [tags.meta, tags.annotation, tags.processingInstruction], color: 'color-mix(in srgb, var(--danger) 45%, var(--muted))' },
  { tag: tags.invalid, color: 'var(--danger)' }
]);

const markdownStyle = HighlightStyle.define([
  // Each level has its own color (--h1 … --h6, set in Settings).
  { tag: tags.heading1, fontSize: '1.7em', fontWeight: '600', color: 'var(--h1)' },
  { tag: tags.heading2, fontSize: '1.4em', fontWeight: '600', color: 'var(--h2)' },
  { tag: tags.heading3, fontSize: '1.2em', fontWeight: '600', color: 'var(--h3)' },
  { tag: tags.heading4, fontWeight: '600', color: 'var(--h4)' },
  { tag: tags.heading5, fontWeight: '600', color: 'var(--h5)' },
  { tag: tags.heading6, fontWeight: '600', color: 'var(--h6)' },
  { tag: tags.strong, fontWeight: '700', color: 'var(--strong)' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.monospace, fontFamily: 'ui-monospace, monospace', background: 'rgba(var(--accent-rgb), .12)', borderRadius: '4px' },
  { tag: tags.link, color: 'var(--accent)', textDecoration: 'underline' },
  { tag: tags.url, color: 'var(--muted)' },
  { tag: tags.quote, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [tags.processingInstruction, tags.contentSeparator], color: 'var(--muted)' }
]);

// ---------- looks ----------

const theme = EditorView.theme(
  {
    '&': { color: 'var(--text)', backgroundColor: 'transparent', height: '100%', fontSize: '.98rem' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.65', overflow: 'auto' },
    '.cm-content': { caretColor: 'var(--accent)', padding: '10px 6px' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'rgba(var(--accent-rgb), .28)' },
    '.cm-placeholder': { color: 'var(--muted)' },
    '.cm-activeLine': { background: 'transparent' }
  },
  { dark: true }
);

// ---------- typing behavior ----------

function run(view: EditorView, a: Action) {
  if (a.kind === 'edit') {
    view.dispatch({ changes: a.changes, selection: { anchor: a.cursor }, scrollIntoView: true, userEvent: 'input.type' });
  } else {
    snippet(a.template)({ state: view.state, dispatch: view.dispatch.bind(view) }, null, a.from, a.to);
  }
  // Brackets around tall contents grow once a snippet or fraction has been put in.
  if (a.enlarge) {
    const changes = enlargeChanges(view.state);
    if (changes.length) view.dispatch({ changes, userEvent: 'input.complete' });
  }
}

const press = (handler: (state: EditorState) => Action | null) => (view: EditorView) => {
  const a = handler(view.state);
  if (!a) return false;
  run(view, a);
  return true;
};

/** The Latex Suite behaviors: snippets, auto-fractions, growing brackets, Tab, and matrix rows. */
function latexSuite(snippets: () => Compiled[]): Extension {
  return Prec.highest([
    EditorView.inputHandler.of((view, from, to, text) => {
      const a = handleTyped(view.state, from, to, text, snippets());
      if (!a) return false;
      run(view, a);
      return true;
    }),
    // Above the editor's own snippet keys, so a matrix can claim Tab even while an outer snippet still has blanks left.
    keymap.of([
      { key: 'Tab', run: (view) => press((s) => handleTab(s, snippets(), hasNextSnippetField(s)))(view) },
      { key: 'Shift-Tab', run: press(handleTabBack) },
      { key: 'Enter', run: press(handleNewRow) },
      { key: 'Shift-Enter', run: press(handleExitMatrix) }
    ])
  ]);
}

/** Where the extensions of downloaded modules go, so they can change while the editor stays open. */
export const moduleSlot = new Compartment();

export type EditorOptions = {
  /** The extensions of the modules that are running now. */
  modules?: Extension[];
  /** What the cards for widgets whose module is not running can do. */
  moduleActions?: DormantActions;
  doc: string;
  snippets: () => Compiled[];
  onChange: (doc: string) => void;
  placeholderText?: string;
  onRequestLink?: () => void;
  onError?: (message: string) => void;
  images?: NoteImages;
  onUpdate?: (view: EditorView) => void;
};

/** Everything that makes the note editor: markdown, live math, and the Latex Suite behaviors. */
export function noteExtensions(o: EditorOptions): Extension[] {
  noteSnippets.get = o.snippets; // (a figure's equation list expands the same snippets)
  return [
    latexSuite(o.snippets),
    mathRanges,
    trackFocus,
    liveMath,
    repaintMath,
    mathPopup,
    tooltips({ parent: document.body }), // so the popup is not clipped by the panel
    history(),
    closeBrackets(),
    EditorState.languageData.of(() => [{ closeBrackets: { brackets: ['(', '[', '{', '$'] } }]),
    markdown({ extensions: GFM, codeLanguages: codeLanguage }),
    richText({ math: (state) => state.field(mathRanges), onRequestLink: o.onRequestLink ?? (() => {}), onError: o.onError ?? (() => {}), images: o.images }),
    syntaxHighlighting(markdownStyle),
    syntaxHighlighting(codeStyle),
    sourceMode,
    deletionKeys((state) => state.field(mathRanges)),
    clipboardHandlers((state) => state.field(mathRanges)),
    syntaxVisibility((state) => state.field(mathRanges)),
    moduleSlot.of(o.modules ?? []),
    dormantWidgets(o.moduleActions ?? {}),
    tableField,
    blockNavigation,
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap]), // Backspace on an opening ( [ { or $ also removes its pair
    EditorView.lineWrapping,
    placeholder(o.placeholderText ?? ''),
    theme,
    EditorView.updateListener.of((u) => {
      if (u.docChanged) o.onChange(u.state.doc.toString());
      if (u.docChanged || u.selectionSet || inSourceMode(u.startState) !== inSourceMode(u.state)) o.onUpdate?.(u.view);
    })
  ];
}
