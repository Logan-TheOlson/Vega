import { Facet, StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { el } from '../format/dom';
import { inSourceMode } from '../format/visibility';
import { findFenced, STATE_ACTION, STATE_TEXT, type Dormant } from './dormant';

/** What the card's buttons do; one that is missing leaves its button off. */
export type DormantActions = { get?: (moduleId: string) => void; enable?: (moduleId: string) => void; open?: (moduleId: string) => void };

/** Tells the editor which fences are dormant now and why (sent whenever modules change). */
export const setDormant = StateEffect.define<Map<string, Dormant>>();
/** Shows or hides the text of the widget block that starts at this position. */
export const toggleText = StateEffect.define<number>();

type Info = { dormant: Map<string, Dormant>; shown: number[] };
const ICON = (d: string) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/** The card: what the widget is, why it is not live, and a button for the way out. With the text shown it is a bar above it. */
class Card extends WidgetType {
  constructor(readonly d: Dormant, readonly fence: string, readonly shown: boolean, readonly actions: DormantActions) { super(); }
  eq(o: Card) { return o.d.moduleId === this.d.moduleId && o.d.state === this.d.state && o.d.error === this.d.error && o.d.name === this.d.name && o.fence === this.fence && o.shown === this.shown; }
  toDOM(view: EditorView) {
    const { d } = this;
    const dom = el('div', 'cm-dormant' + (this.shown ? ' open' : ''));
    dom.dataset.state = d.state;
    el('span', 'cm-dormant-icon', dom).innerHTML = d.icon ? ICON(d.icon) : '';
    const text = el('span', 'cm-dormant-text', dom);
    text.textContent = `${d.name} widget · ${STATE_TEXT[d.state]}`;
    if (d.error) { text.title = d.error; el('span', 'cm-dormant-error', dom).textContent = d.error; }
    const act = STATE_ACTION[d.state];
    const run = act && ({ get: this.actions.get, enable: this.actions.enable, open: this.actions.open }[act.action] as ((id: string) => void) | undefined);
    const button = (label: string, f: () => void, cls = '') => {
      const b = el('button', 'cm-dormant-btn ' + cls, dom);
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', f);
    };
    if (act && run) button(act.label, () => run(d.moduleId), 'primary');
    button(this.shown ? 'Hide text' : 'Show text', () => view.dispatch({ effects: toggleText.of(view.posAtDOM(dom)) }));
    return dom;
  }
  ignoreEvent() { return true; }
}

const actionsFacet = Facet.define<DormantActions, DormantActions>({ combine: (v) => v[0] ?? {} });

function build(state: EditorState): DecorationSet {
  if (inSourceMode(state)) return Decoration.none; // (source mode: the text shows)
  const info = state.field(infoField), actions = state.facet(actionsFacet);
  const out: Range<Decoration>[] = [];
  for (const b of findFenced(state.doc.toString(), new Set(info.dormant.keys()))) {
    const shown = info.shown.includes(b.from);
    const card = new Card(info.dormant.get(b.fence)!, b.fence, shown, actions);
    out.push(shown ? Decoration.widget({ widget: card, block: true, side: -1 }).range(b.from) : Decoration.replace({ widget: card, block: true }).range(b.from, b.to));
  }
  return Decoration.set(out, true);
}

const infoField = StateField.define<Info>({
  create: () => ({ dormant: new Map(), shown: [] }),
  update: (v, tr) => {
    let { dormant, shown } = v;
    if (tr.docChanged) shown = shown.map((p) => tr.changes.mapPos(p, 1));
    for (const e of tr.effects) {
      if (e.is(setDormant)) dormant = e.value;
      else if (e.is(toggleText)) shown = shown.includes(e.value) ? shown.filter((p) => p !== e.value) : [...shown, e.value];
    }
    return dormant === v.dormant && shown === v.shown ? v : { dormant, shown };
  }
});

/** The cards (and, where the text is shown, the bars above it) as the editor draws them. */
export const dormantDecorations = StateField.define<DecorationSet>({
  create: build,
  update: (set, tr) => (tr.docChanged || inSourceMode(tr.state) !== inSourceMode(tr.startState) || tr.effects.some((e) => e.is(setDormant) || e.is(toggleText)) ? build(tr.state) : set),
  provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((view) => view.state.field(f).update({ filter: (_a, _b, d) => !d.spec.widget?.shown }))]
});

/**
 * A widget in a note whose module is not running shows as a card instead of its text (the text stays in the note, and
 * is copied and saved as it is). "Show text" opens the block as plain, editable text under a bar. Part of the app, not
 * of any module.
 */
export function dormantWidgets(actions: DormantActions): Extension {
  return [infoField, dormantDecorations, actionsFacet.of(actions)];
}
