/**
 * Copy and cut in normal mode put what you see on the clipboard: the text without its hidden marks. The markdown
 * travels along in a Vega-only format, so pasting back into a note keeps the formatting. Source mode copies raw.
 */
import { EditorView } from '@codemirror/view';
import type { EditorState } from '@codemirror/state';
import type { MathRange } from '../latex/mathmode';
import { headingBeingEdited, hiddenMarks, inSourceMode, type Hidden } from './visibility';

let lastPlain = '';

export const VEGA_MARKDOWN = 'application/x-vega-markdown';

/** `raw` (the text from `from`) without the hidden marks. */
export function renderedText(raw: string, from: number, hidden: Hidden[]): string {
  let out = '', at = 0;
  for (const h of [...hidden].filter((x) => !x.collapse).sort((a, b) => a.from - b.from)) {
    const a = Math.max(0, h.from - from), b = Math.min(raw.length, h.to - from);
    if (b <= at || a >= raw.length) continue;
    out += raw.slice(at, Math.max(at, a));
    at = Math.max(at, b);
  }
  return out + raw.slice(at);
}

/** What copying the selection puts on the clipboard: [visible text, raw markdown], or null when the default will do. */
export function copyOf(state: EditorState, math: MathRange[]): { plain: string; raw: string } | null {
  if (inSourceMode(state) || state.selection.ranges.length > 1) return null;
  const r = state.selection.main;
  if (r.empty) return null;
  const raw = state.sliceDoc(r.from, r.to);
  const plain = renderedText(raw, r.from, hiddenMarks(state, r.from, r.to, math, headingBeingEdited(state)));
  return plain === raw ? null : { plain, raw };
}

export const clipboardHandlers = (math: (state: EditorState) => MathRange[]) => EditorView.domEventHandlers({
  copy(e, view) { return put(e, view, math, false); },
  cut(e, view) { return put(e, view, math, true); },
  paste(e, view) {
    const raw = e.clipboardData?.getData(VEGA_MARKDOWN), plain = e.clipboardData?.getData('text/plain');
    // (only when the plain text is what that copy put there too: if something else was copied since, the plain text differs)
    if (!raw || !plain || plain !== lastPlain) return false;
    e.preventDefault();
    view.dispatch(view.state.replaceSelection(raw), { scrollIntoView: true, userEvent: 'input.paste' });
    return true;
  }
});

function put(e: ClipboardEvent, view: EditorView, math: (state: EditorState) => MathRange[], cut: boolean) {
  const c = copyOf(view.state, math(view.state));
  if (!c || !e.clipboardData) return false;
  e.preventDefault();
  lastPlain = c.plain;
  e.clipboardData.setData('text/plain', c.plain);
  e.clipboardData.setData(VEGA_MARKDOWN, c.raw);
  if (cut) view.dispatch(view.state.replaceSelection(''), { scrollIntoView: true, userEvent: 'delete.cut' });
  return true;
}
