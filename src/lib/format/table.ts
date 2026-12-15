import { syntaxTree } from '@codemirror/language';
import katex from 'katex';
import { StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { drawable, inlineParts, parseTable, type Table } from '../tablemd';
import { focusState, touchesSelection } from './focus';
import { inSourceMode } from './visibility';

/**
 * Tables shown as real tables. While the cursor is in one (or you click it) it turns back into its Markdown to edit; away
 * from it, it is drawn (maths in cells too). Tables with HTML tags in them stay as source, since drawing them would lose that.
 */
class TableWidget extends WidgetType {
  constructor(readonly text: string, readonly table: Table) { super(); }
  eq(o: TableWidget) { return o.text === this.text; }
  ignoreEvent() { return true; }
  toDOM(view: EditorView) {
    const wrap = document.createElement('div');
    wrap.className = 'cm-table-render';
    const table = wrap.appendChild(document.createElement('table'));
    const cell = (tag: 'th' | 'td', text: string, align: Table['align'][number]) => {
      const c = document.createElement(tag);
      if (align) c.style.textAlign = align;
      for (const p of inlineParts(text)) {
        if (!p.style) { c.append(p.text); continue; }
        if (p.style === 'math') {
          const m = document.createElement('span');
          katex.render(p.text, m, { throwOnError: false, strict: false, trust: false });
          c.append(m);
          continue;
        }
        const e = document.createElement({ b: 'strong', i: 'em', s: 's', code: 'code' }[p.style]);
        e.textContent = p.text;
        c.append(e);
      }
      return c;
    };
    const head = table.createTHead().insertRow();
    this.table.head.forEach((h, i) => head.append(cell('th', h, this.table.align[i])));
    const body = table.createTBody();
    for (const r of this.table.rows) { const tr = body.insertRow(); r.forEach((c, i) => tr.append(cell('td', c, this.table.align[i]))); }
    // a click edits it: the cursor goes in, which shows the Markdown
    wrap.addEventListener('mousedown', (e) => {
      e.preventDefault();
      view.dispatch({ selection: { anchor: view.posAtDOM(wrap) } });
      view.focus();
    });
    return wrap;
  }
}

const build = (state: EditorState): DecorationSet => {
  const out: Range<Decoration>[] = [];
  syntaxTree(state).iterate({
    enter: (n) => {
      if (n.name !== 'Table') return;
      if (!inSourceMode(state) && !touchesSelection(state, n.from, n.to)) {
        const text = state.sliceDoc(n.from, n.to), table = parseTable(text.split('\n'));
        if (table && drawable(table)) out.push(Decoration.replace({ widget: new TableWidget(text, table), block: true }).range(n.from, n.to));
      }
      return false;
    }
  });
  return Decoration.set(out);
};

export const tableField = StateField.define<DecorationSet>({
  create: build,
  update: (set, tr) =>
    tr.docChanged || tr.selection || syntaxTree(tr.state) !== syntaxTree(tr.startState) || tr.state.field(focusState, false) !== tr.startState.field(focusState, false) || inSourceMode(tr.state) !== inSourceMode(tr.startState)
      ? build(tr.state) : set,
  provide: (f) => EditorView.decorations.from(f)
});
