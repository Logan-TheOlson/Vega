/**
 * Suggests tags while one is being typed (#ex → #exam). The suggestions show in a small list under the text;
 * Tab puts the first one in, and Tab again goes to the next (Shift+Tab goes back). Typing anything else, moving the
 * cursor, or Esc ends it.
 */
import { EditorState, Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import { EditorView, keymap, showTooltip, type Tooltip } from '@codemirror/view';
import { partialTag, suggestTags } from '../tags';

type Known = { tag: string; count: number }[];

type Cycle = {
  /** Where the tag's text (after the #) starts, and where it ends now. */
  from: number;
  to: number;
  list: string[];
  /** Which suggestion is in the text now; -1 while only the typed text is there. */
  index: number;
};

const setCycle = StateEffect.define<Cycle | null>();

function suggestionsAt(state: EditorState, known: () => Known): Cycle | null {
  const sel = state.selection.main;
  if (!sel.empty) return null;
  const line = state.doc.lineAt(sel.head);
  const part = partialTag(line.text.slice(0, sel.head - line.from));
  if (!part) return null;
  const list = suggestTags(part.prefix, known());
  return list.length ? { from: line.from + part.start, to: sel.head, list, index: -1 } : null;
}

export function tagComplete(known: () => Known): Extension {
  const field = StateField.define<Cycle | null>({
    create: () => null,
    update(value, tr) {
      for (const e of tr.effects) if (e.is(setCycle)) return e.value;
      if (!tr.docChanged && !tr.selection) return value;
      return suggestionsAt(tr.state, known);
    },
    provide: (f) =>
      showTooltip.compute([f], (state): Tooltip | null => {
        const c = state.field(f);
        if (!c) return null;
        return {
          pos: c.from,
          above: false,
          create() {
            const dom = document.createElement('div');
            dom.className = 'cm-tag-suggest';
            c.list.forEach((t, i) => {
              const item = document.createElement('span');
              item.className = i === c.index ? 'on' : '';
              item.textContent = `#${t}`;
              dom.appendChild(item);
            });
            const hint = document.createElement('kbd');
            hint.textContent = 'Tab';
            dom.appendChild(hint);
            return { dom };
          }
        };
      })
  });

  const cycle = (dir: 1 | -1) => (view: EditorView): boolean => {
    const c = view.state.field(field);
    if (!c) return false;
    const n = c.list.length;
    const index = c.index < 0 ? (dir === 1 ? 0 : n - 1) : (c.index + dir + n) % n;
    const text = c.list[index];
    view.dispatch({
      changes: { from: c.from, to: c.to, insert: text },
      selection: { anchor: c.from + text.length },
      effects: setCycle.of({ ...c, to: c.from + text.length, index }),
      userEvent: 'input.complete'
    });
    return true;
  };

  return [
    field,
    // Above the editor's other Tab keys (snippets, lists, tables): Tab only means "next suggestion" while one is showing.
    Prec.highest(keymap.of([
      { key: 'Tab', run: cycle(1) },
      { key: 'Shift-Tab', run: cycle(-1) },
      { key: 'Escape', run: (view) => { if (!view.state.field(field)) return false; view.dispatch({ effects: setCycle.of(null) }); return true; } }
    ]))
  ];
}
