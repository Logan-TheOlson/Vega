/**
 * Links without their markdown: the address is never shown in the text. With the caret (or a click) in a link, a small
 * popover under it holds the link's text and address, and buttons to open it, or take the link off. Ctrl+K, when the
 * caret is in a link, goes to that popover.
 */
import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState } from '@codemirror/state';
import { EditorView, showTooltip, type Tooltip } from '@codemirror/view';
import { invoke } from '@tauri-apps/api/core';
import { focusState } from './focus';
import { inSourceMode } from './visibility';

export type LinkAt = { from: number; to: number; text: string; url: string };

/** The link the position is in (a `[text](address)` link, not a picture), or null. */
export function linkAt(state: EditorState, pos: number): LinkAt | null {
  for (let n: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(state).resolveInner(pos, -1); n; n = n.parent) {
    if (n.name === 'Image') return null;
    if (n.name !== 'Link') continue;
    const url = n.getChild('URL');
    const marks = n.getChildren('LinkMark');
    if (!url || marks.length < 2) return null;
    return { from: n.from, to: n.to, text: state.sliceDoc(marks[0].to, marks[1].from), url: state.sliceDoc(url.from, url.to) };
  }
  return null;
}

/** The markdown of a link with this text and address; no address leaves just the text. */
export function relink(text: string, url: string): string {
  const t = text.replace(/[\[\]]/g, '');
  const u = url.trim().replace(/\s/g, '%20').replace(/\)/g, '%29');
  return u && t ? `[${t}](${u})` : t;
}

const SAFE = /^https?:\/\//i;
/** Whether a field of the popover has focus (then the editor is not focused, but the popover stays). */
let inPop = false;

function field(view: EditorView, label: string, value: string, onEnter: () => void) {
  const wrap = document.createElement('label');
  wrap.className = 'cm-link-field';
  wrap.append(label);
  const input = document.createElement('input');
  input.value = value;
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.addEventListener('focus', () => { inPop = true; });
  input.addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement?.closest('.cm-link-pop')) return;
    inPop = false;
    if (!view.hasFocus) view.dispatch({}); // (the popover goes once nothing of the link has focus)
  }, 0));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); onEnter(); }
    else if (e.key === 'Escape') { e.preventDefault(); view.focus(); }
    e.stopPropagation();
  });
  wrap.append(input);
  return { wrap, input };
}

function popover(view: EditorView, link: LinkAt): HTMLElement {
  const dom = document.createElement('div');
  dom.className = 'cm-link-pop';
  let at = link; // (the link's place moves as the note is edited)
  const place = () => linkAt(view.state, at.from + 1) ?? at;
  const save = () => {
    at = place();
    const next = relink(text.input.value || at.text, url.input.value);
    if (next === view.state.sliceDoc(at.from, at.to)) return;
    view.dispatch({ changes: { from: at.from, to: at.to, insert: next }, userEvent: 'input.format' });
  };
  const text = field(view, 'Text', link.text, save);
  const url = field(view, 'Address', link.url, save);
  for (const f of [text, url]) f.input.addEventListener('blur', save);
  const buttons = document.createElement('div');
  buttons.className = 'cm-link-buttons';
  const button = (label: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', run);
    buttons.append(b);
  };
  button('Open', () => { if (SAFE.test(url.input.value)) invoke('open_link', { url: url.input.value }).catch(() => {}); });
  button('Remove link', () => {
    at = place();
    view.dispatch({ changes: { from: at.from, to: at.to, insert: at.text }, userEvent: 'input.format' });
    view.focus();
  });
  dom.append(text.wrap, url.wrap, buttons);
  return dom;
}

/** The popover for the link the caret is in. */
export const linkPopover = StateField.define<Tooltip | null>({
  create: () => null,
  update(prev, tr) {
    const s = tr.state;
    if (inSourceMode(s) || (s.field(focusState, false) === false && !inPop) || s.selection.ranges.length > 1) return null;
    const sel = s.selection.main;
    const link = linkAt(s, sel.head);
    if (!link || sel.from < link.from || sel.to > link.to) return null;
    // the same link: keep the popover, and the field being typed in (unless the link was changed from the text)
    if (prev && (prev as Tooltip & { key?: number }).key === link.from && (inPop || !tr.docChanged)) return prev;
    const tip: Tooltip & { key?: number } = { pos: link.from, above: false, strictSide: true, arrow: false, create: (view) => ({ dom: popover(view, link) }) };
    tip.key = link.from;
    return tip;
  },
  provide: (f) => showTooltip.from(f)
});

/** Ctrl+K in a link goes to its popover's address field. Returns false elsewhere (the toolbar asks for a new link). */
export function focusLinkPopover(view: EditorView): boolean {
  if (!linkAt(view.state, view.state.selection.main.head)) return false;
  const input = document.querySelector<HTMLInputElement>('.cm-link-pop input:last-of-type') ?? document.querySelector<HTMLInputElement>('.cm-link-pop input');
  if (!input) return false;
  input.focus();
  input.select();
  return true;
}

export const linkEditing = [linkPopover];
