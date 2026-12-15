/**
 * Draws the formatting of a note as you type: underline, colors, fonts and sizes, alignment, checkboxes,
 * lists, images and links, and the Word keyboard shortcuts. What shows or hides is decided by visibility.ts:
 * the tags and markers never show in normal mode (links and code fences still reveal while edited, until
 * they have their own editors), and nothing is drawn in source mode.
 */
import { indentWithTab } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { Prec, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { invoke } from '@tauri-apps/api/core';
import type { MathRange } from '../latex/mathmode';
import {
  blockOf, clearFormatting, indentList, indentText, insertImage, moveInTable, setAlign, setBlock, stepSize, toggleBold, toggleCode, toggleItalic, toggleStrike,
  toggleSub, toggleSup, toggleUnderline, type Block, type Spec
} from './commands';
import { touchesSelection } from './focus';
import { focusLinkPopover, linkEditing } from './linkedit';
import { inSourceMode, setSourceMode, toggleSourceMode } from './visibility';
import { quoteMarkHides } from './marks';
import { stepOverHidden } from './stepover';
import { imageFiles, type NoteImages } from './image';
import { IMAGE_SRC, splitAlt, withWidth } from '../images';
import { bulletGlyph, letterStart, numberMark } from './listmark';
import { effectiveAlign, lineAlign, scanInline, styleString, TAG_CSS } from './inline';

export type RichTextOptions = {
  math: (state: EditorState) => MathRange[];
  /** Ctrl+K: the toolbar asks for the address. */
  onRequestLink: () => void;
  onError: (message: string) => void;
  /** Where pictures are kept. Without it, pasting a picture does nothing and only old inline pictures show. */
  images?: NoteImages;
};

const touches = touchesSelection;
const inMath = (math: MathRange[], from: number, to: number) => math.some((m) => from >= m.from && to <= m.to);
const inCode = (n: string) => n === 'InlineCode' || n === 'CodeText' || n === 'FencedCode' || n === 'CodeBlock';
const SAFE_IMAGE = /^(?:data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+)$/;

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) { super(); }
  eq(o: CheckboxWidget) { return o.checked === this.checked; }
  toDOM(view: EditorView) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.checked;
    box.className = 'cm-task-box';
    box.addEventListener('mousedown', (e) => e.preventDefault());
    box.addEventListener('click', (e) => {
      e.preventDefault();
      const at = view.posAtDOM(box);
      view.dispatch({ changes: { from: at + 1, to: at + 2, insert: this.checked ? ' ' : 'x' } });
    });
    return box;
  }
  ignoreEvent() { return true; }
}

class ImageWidget extends WidgetType {
  constructor(readonly src: string, readonly alt: string, readonly images?: NoteImages) { super(); }
  eq(o: ImageWidget) { return o.src === this.src && o.alt === this.alt; }
  toDOM(view: EditorView) {
    const { text, width } = splitAlt(this.alt);
    const wrap = document.createElement('span');
    wrap.className = 'cm-img-wrap';
    const img = document.createElement('img');
    if (IMAGE_SRC.test(this.src)) {
      // a stored picture: fetched from its file
      this.images?.url(this.src).then((u) => { if (u) img.src = u; else img.title = 'Picture not found'; }).catch(() => (img.title = 'Picture not found'));
    } else img.src = this.src;
    img.alt = text;
    img.className = 'cm-note-image';
    img.draggable = false;
    // The wrapper sets the size: three quarters of the note's width (never bigger than the picture itself), or the width it was given.
    if (width) wrap.style.width = `${width}px`;
    else img.addEventListener('load', () => wrap.style.setProperty('--nat', `${img.naturalWidth}px`));
    /** The picture's link in the note, starting where this widget is. */
    const link = () => {
      const from = view.posAtDOM(wrap);
      const line = view.state.doc.lineAt(from);
      const m = /^!\[([^\]]*)\]\([^)]*\)/.exec(line.text.slice(from - line.from));
      return m ? { from, alt: m[1], length: m[0].length } : null;
    };
    // Clicking selects the whole picture, so Backspace removes it.
    img.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const l = link();
      if (l) view.dispatch({ selection: { anchor: l.from, head: l.from + l.length } });
      view.focus();
    });
    // The corner handle sets the width: dragging it follows the pointer, and the note is changed when it is let go.
    const handle = document.createElement('span');
    handle.className = 'cm-img-handle';
    handle.title = 'Drag to resize (double-click for the default size)';
    const resize = (w: number | null) => {
      const l = link();
      if (l) view.dispatch({ changes: { from: l.from + 2, to: l.from + 2 + l.alt.length, insert: withWidth(l.alt, w) } });
    };
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const x0 = e.clientX, w0 = wrap.getBoundingClientRect().width;
      const max = Math.max(80, (view.contentDOM.clientWidth || 800) - 8);
      let w = w0, frame = 0;
      handle.setPointerCapture(e.pointerId);
      wrap.classList.add('resizing');
      // follows the pointer once per frame, from the pointer's latest position
      const show = () => { frame = 0; wrap.style.width = `${w}px`; };
      const move = (m: PointerEvent) => { w = Math.max(48, Math.min(max, w0 + m.clientX - x0)); if (!frame) frame = requestAnimationFrame(show); };
      const up = () => {
        handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
        cancelAnimationFrame(frame);
        wrap.classList.remove('resizing');
        wrap.style.width = `${w}px`;
        resize(Math.round(w));
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
    handle.addEventListener('dblclick', (e) => { e.preventDefault(); e.stopPropagation(); resize(null); });
    handle.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    wrap.append(img, handle);
    return wrap;
  }
  ignoreEvent() { return true; }
}

export const LANGUAGES = ['', 'python', 'javascript', 'typescript', 'java', 'c', 'cpp', 'csharp', 'go', 'rust', 'sql', 'bash', 'html', 'css', 'json', 'yaml', 'markdown', 'latex', 'r', 'matlab'];

/** The code block's language, as a menu where its opening fence was. The menu is drawn here (a native one ignores the theme). */
class LanguageWidget extends WidgetType {
  constructor(readonly lang: string) { super(); }
  eq(o: LanguageWidget) { return o.lang === this.lang; }
  toDOM(view: EditorView) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cm-code-lang';
    btn.setAttribute('aria-label', 'Code language');
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.textContent = this.lang || 'plain text';
    btn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = document.querySelector('.cm-lang-menu');
      if (open) { open.remove(); return; }
      const menu = document.createElement('div');
      menu.className = 'cm-lang-menu';
      menu.setAttribute('role', 'listbox');
      const choose = (lang: string) => {
        close();
        const from = view.posAtDOM(btn), line = view.state.doc.lineAt(from);
        const m = /^(\s*(?:`{3,}|~{3,}))\s*[^\s`]*/.exec(line.text);
        if (m) view.dispatch({ changes: { from: line.from, to: line.from + m[0].length, insert: m[1] + lang }, userEvent: 'input.format' });
        view.focus();
      };
      for (const l of LANGUAGES.includes(this.lang) ? LANGUAGES : [...LANGUAGES, this.lang]) {
        const item = document.createElement('button');
        item.type = 'button';
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(l === this.lang));
        item.textContent = l || 'plain text';
        item.addEventListener('mousedown', (ev) => ev.preventDefault());
        item.addEventListener('click', () => choose(l));
        menu.append(item);
      }
      const close = () => { menu.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true); };
      const away = (ev: Event) => { if (!menu.contains(ev.target as Node) && ev.target !== btn) close(); };
      const key = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
        if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
        ev.preventDefault();
        const items = [...menu.children] as HTMLElement[], i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      };
      document.addEventListener('pointerdown', away, true);
      document.addEventListener('keydown', key, true);
      document.body.append(menu);
      const r = btn.getBoundingClientRect();
      menu.style.left = `${Math.min(r.left, innerWidth - menu.offsetWidth - 8)}px`;
      const room = innerHeight - r.bottom - 12;
      menu.style.maxHeight = `${Math.max(160, Math.min(320, room))}px`;
      menu.style.top = room >= 160 ? `${r.bottom + 4}px` : `${Math.max(8, r.top - Math.min(320, menu.scrollHeight) - 4)}px`;
      (menu.querySelector('[aria-selected="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
    });
    return btn;
  }
  ignoreEvent() { return true; }
}

/** A list marker drawn as a dot, star, dash, number or letter (see listmark.ts). */
class MarkWidget extends WidgetType {
  constructor(readonly text: string) { super(); }
  eq(o: MarkWidget) { return o.text === this.text; }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-bullet';
    el.textContent = this.text;
    return el;
  }
}
const BULLET = /^(\s*)([-*+]) (?!\[[ xX]\] )/;
const NUMBER = /^(\s*)(\d+)([.)]) /;

function build(view: EditorView, opts: RichTextOptions): DecorationSet {
  const { state } = view;
  if (inSourceMode(state)) return Decoration.none;
  const math = opts.math(state);
  const tree = syntaxTree(state);
  const out: Range<Decoration>[] = [];
  const seen = new Set<number>();

  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const line = state.doc.lineAt(pos);
      pos = line.to + 1;
      if (seen.has(line.number)) continue;
      seen.add(line.number);

      // alignment
      const { from: cFrom, marked } = lineAlign(line.text);
      const align = effectiveAlign(line.text); // a line of pictures is centered unless it says otherwise
      if (align !== 'left' || marked) out.push(Decoration.line({ attributes: { style: `text-align:${align}` } }).range(line.from));
      if (marked) out.push(Decoration.replace({}).range(line.from + cFrom, line.to));

      // list markers: shown as a dot, star, dash, number or letter
      const lm = BULLET.exec(line.text) ?? NUMBER.exec(line.text);
      if (lm) {
        const at = line.from + lm[1].length;
        const len = lm[0].length - lm[1].length - 1;
        if (!inMath(math, at, at + len) && !inCode(tree.resolveInner(at, 1).name)) {
          const level = Math.floor(lm[1].length / 2);
          const text = lm[3] ? numberMark(Number(lm[2]), lm[3], level) : bulletGlyph(lm[2], level);
          out.push(Decoration.replace({ widget: new MarkWidget(text) }).range(at, at + len));
        }
      }

      // underline, color, highlight, font, size
      if (line.text.includes('<')) {
        for (const t of scanInline(line.text)) {
          const o0 = line.from + t.openFrom, o1 = line.from + t.openTo, c0 = line.from + t.closeFrom, c1 = line.from + t.closeTo;
          if (inMath(math, o0, c1)) continue;
          const node = tree.resolveInner(o0, 1).name;
          if (node === 'InlineCode' || node === 'CodeText' || node === 'FencedCode' || node === 'CodeBlock') continue;
          const css = t.tag === 'span' ? styleString(t.style) : TAG_CSS[t.tag];
          if (css && o1 < c0) out.push(Decoration.mark({ attributes: { style: css } }).range(o1, c0));
          out.push(Decoration.replace({}).range(o0, o1), Decoration.replace({}).range(c0, c1));
        }
      }

      // pictures
      if (line.text.includes('![')) {
        for (const m of line.text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)) {
          const a = line.from + m.index!;
          if (!(SAFE_IMAGE.test(m[2]) || (opts.images && IMAGE_SRC.test(m[2]))) || inMath(math, a, a + m[0].length)) continue;
          out.push(Decoration.replace({ widget: new ImageWidget(m[2], m[1], opts.images) }).range(a, a + m[0].length));
        }
      }
    }
  }

  // checkboxes, tables and links come from the Markdown syntax tree
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from, to,
      enter: (n) => {
        if (n.name === 'TaskMarker') {
          const checked = /x/i.test(state.doc.sliceString(n.from, n.to));
          out.push(Decoration.replace({ widget: new CheckboxWidget(checked) }).range(n.from, n.to));
          if (checked) out.push(Decoration.line({ class: 'cm-task-done' }).range(state.doc.lineAt(n.from).from));
        } else if (n.name === 'FencedCode') {
          // one block: a shared background, the fences gone, and the language chosen from a menu in the corner
          const first = state.doc.lineAt(n.from), last = state.doc.lineAt(n.to);
          for (let k = first.number; k <= last.number; k++) {
            const l = state.doc.line(k);
            const edge = k === first.number ? ' cm-code-first' : k === last.number ? ' cm-code-last' : '';
            out.push(Decoration.line({ class: `cm-codeblock${edge}${edge ? ' cm-fence-hidden' : ''}` }).range(l.from));
          }
          const lead = /^\s*(?:`{3,}|~{3,})\s*([^\s`]*)/.exec(first.text);
          if (lead) out.push(Decoration.replace({ widget: new LanguageWidget(lead[1]) }).range(first.from, first.from + lead[0].length));
          if (last.number > first.number && /^\s*(?:`{3,}|~{3,})\s*$/.test(last.text) && last.length) out.push(Decoration.replace({}).range(last.from, last.to));
        } else if (n.name === 'Blockquote') {
          for (let k = state.doc.lineAt(n.from).number; k <= state.doc.lineAt(n.to).number; k++) out.push(Decoration.line({ class: 'cm-quote-line' }).range(state.doc.line(k).from));
        } else if (n.name === 'QuoteMark') {
          if (inMath(math, n.from, n.to)) return;
          const ql = state.doc.lineAt(n.from);
          if (!quoteMarkHides(ql.text, n.to - ql.from)) return; // (nothing to see as a quote yet)
          out.push(Decoration.replace({}).range(n.from, state.doc.sliceString(n.to, n.to + 1) === ' ' ? n.to + 1 : n.to));
        } else if (n.name === 'LinkMark' || n.name === 'URL' || n.name === 'LinkTitle' || n.name === 'LinkLabel') {
          const parent = n.node.parent;
          if (!parent || parent.name !== 'Link') return;
          if (inMath(math, n.from, n.to)) return;
          out.push(Decoration.replace({}).range(n.from, n.to));
        }
      }
    });
  }
  return Decoration.set(out, true);
}

function plugin(opts: RichTextOptions) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) { this.decorations = build(view, opts); }
      update(u: ViewUpdate) {
        if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || u.transactions.some((t) => t.effects.some((e) => e.is(setSourceMode)))) this.decorations = build(u.view, opts);
      }
    },
    { decorations: (v) => v.decorations, provide: (p) => EditorView.atomicRanges.of((view) => view.plugin(p)?.decorations ?? Decoration.none) }
  );
}

/** Ctrl/Cmd+click on a link opens it in the browser. */
const openLinks = EditorView.domEventHandlers({
  click(e, view) {
    if (!(e.ctrlKey || e.metaKey)) return false;
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos === null) return false;
    for (let n: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(view.state).resolveInner(pos, 1); n; n = n.parent) {
      if (n.name === 'Link') {
        const url = n.getChild('URL');
        if (url) {
          const href = view.state.doc.sliceString(url.from, url.to);
          if (/^https?:\/\//i.test(href)) invoke('open_link', { url: href }).catch(() => {});
          e.preventDefault();
          return true;
        }
      }
    }
    return false;
  }
});

function apply(view: EditorView, spec: Spec) {
  if (!spec) return false;
  view.dispatch(spec);
  return true;
}
const cmd = (f: (s: EditorState) => Spec) => (view: EditorView) => apply(view, f(view.state)) || true;
const block = (b: Block) => cmd((s) => setBlock(s, b));

function formatKeymap(opts: RichTextOptions) {
  return keymap.of([
    { key: 'Mod-b', run: cmd(toggleBold), preventDefault: true },
    { key: 'Mod-i', run: cmd(toggleItalic), preventDefault: true },
    { key: 'Mod-u', run: cmd(toggleUnderline), preventDefault: true },
    { key: 'Mod-Shift-x', run: cmd(toggleStrike), preventDefault: true },
    { key: 'Mod-`', run: cmd(toggleCode), preventDefault: true },
    { key: 'Mod-.', run: cmd(toggleSup), preventDefault: true },
    { key: 'Mod-,', run: cmd(toggleSub), preventDefault: true },
    { key: 'Mod-k', run: (view) => focusLinkPopover(view) || (opts.onRequestLink(), true), preventDefault: true },
    { key: 'Mod-e', run: cmd((s) => setAlign(s, 'center')), preventDefault: true },
    { key: 'Mod-l', run: cmd((s) => setAlign(s, 'left')), preventDefault: true },
    { key: 'Mod-r', run: cmd((s) => setAlign(s, 'right')), preventDefault: true },
    { key: 'Mod-j', run: cmd((s) => setAlign(s, 'justify')), preventDefault: true },
    { key: 'Mod-Alt-0', run: block('p'), preventDefault: true },
    { key: 'Mod-Alt-1', run: block('h1'), preventDefault: true },
    { key: 'Mod-Alt-2', run: block('h2'), preventDefault: true },
    { key: 'Mod-Alt-3', run: block('h3'), preventDefault: true },
    { key: 'Mod-Shift-7', run: block('number'), preventDefault: true },
    { key: 'Mod-Shift-8', run: block('bullet'), preventDefault: true },
    { key: 'Mod-Shift-9', run: block('check'), preventDefault: true },
    { key: 'Mod-Shift-.', run: cmd((s) => stepSize(s, 1)), preventDefault: true },
    { key: 'Mod-Shift-,', run: cmd((s) => stepSize(s, -1)), preventDefault: true },
    { key: 'Mod-\\', run: cmd(clearFormatting), preventDefault: true },
    { key: 'Mod-Shift-m', run: toggleSourceMode, preventDefault: true }
  ]);
}

/** Tab moves between table cells and indents list items; otherwise it indents as usual. */
const tabKeys = keymap.of([
  {
    key: 'Tab',
    run: (view) => {
      const t = moveInTable(view.state, 1);
      if (t) return apply(view, t);
      const kind = blockOf(view.state.doc.lineAt(view.state.selection.main.head).text).kind;
      if (kind === 'bullet' || kind === 'check' || kind === 'number') return apply(view, indentList(view.state, 1)) || true;
      const spec = indentText(view.state, 1);
      return spec ? apply(view, spec) : indentWithTab.run!(view);
    }
  },
  {
    key: 'Shift-Tab',
    run: (view) => {
      const t = moveInTable(view.state, -1);
      if (t) return apply(view, t);
      const kind = blockOf(view.state.doc.lineAt(view.state.selection.main.head).text).kind;
      if (kind === 'bullet' || kind === 'check' || kind === 'number') return apply(view, indentList(view.state, -1)) || true;
      const spec = indentText(view.state, -1);
      return spec ? apply(view, spec) : indentWithTab.shift!(view);
    }
  }
]);

/** Pasting or dropping a picture puts it in the note. */
function pictures(opts: RichTextOptions) {
  const take = (view: EditorView, files: File[]) => {
    const images = opts.images;
    if (!images) return opts.onError('Pictures can’t be added here.');
    Promise.all(files.map((f) => images.save(f)))
      .then((srcs) => srcs.forEach((src) => apply(view, insertImage(view.state, src))))
      .catch((e) => opts.onError(e instanceof Error ? e.message : String(e)));
  };
  return EditorView.domEventHandlers({
    paste(e, view) {
      const files = imageFiles(e.clipboardData);
      if (!files.length) return false;
      e.preventDefault();
      take(view, files);
      return true;
    },
    drop(e, view) {
      const files = imageFiles(e.dataTransfer);
      if (!files.length) return false;
      e.preventDefault();
      const at = view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (at !== null) view.dispatch({ selection: { anchor: at } });
      take(view, files);
      return true;
    }
  });
}

/** `a. ` at the start of a line becomes a lettered list item. */
const letterLists = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== ' ' || from !== to) return false;
  const line = view.state.doc.lineAt(from);
  const hit = letterStart(view.state.sliceDoc(line.from, from));
  if (!hit) return false;
  view.dispatch({ changes: { from: line.from + hit.from, to: from, insert: `${hit.marker} ` }, userEvent: 'input.type' });
  return true;
});

export function richText(opts: RichTextOptions): Extension[] {
  return [letterLists, linkEditing, plugin(opts), openLinks, pictures(opts), Prec.high(formatKeymap(opts)), stepOverHidden, tabKeys];
}
