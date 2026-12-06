import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import type { MarkKind } from '../ink';

/**
 * The editor's side of ink: the marks drawn on the text (highlight, underline, circle). They are positions in the note, so
 * the editor moves them along as the text changes.
 */
export const cssColor = (c: string) => (c === 'text' ? 'var(--text)' : c === 'accent' ? 'var(--accent)' : c);

// ---------- marks ----------

export type PlacedMark = { kind: MarkKind; color: string; from: number; to: number };
export const setMarks = StateEffect.define<PlacedMark[]>();
export const addMark = StateEffect.define<PlacedMark>();
/** Takes off every mark covering this position. */
export const eraseMarksAt = StateEffect.define<number>();

const CLASS: Record<MarkKind, string> = { hl: 'ink-hl', ul: 'ink-ul', circle: 'ink-circle' };
const deco = (m: PlacedMark) => Decoration.mark({ class: CLASS[m.kind], attributes: { style: `--ink:${cssColor(m.color)}` }, ink: m }).range(m.from, m.to);

export const markField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setMarks)) set = Decoration.set(e.value.filter((m) => m.to > m.from).map(deco), true);
      else if (e.is(addMark)) set = set.update({ add: [deco(e.value)], sort: true });
      else if (e.is(eraseMarksAt)) set = set.update({ filter: (from, to) => !(from <= e.value && e.value <= to) });
    }
    return set;
  },
  provide: (f) => EditorView.decorations.from(f)
});

/** The marks on the text now, with their current positions. */
export function currentMarks(view: EditorView): PlacedMark[] {
  const out: PlacedMark[] = [];
  view.state.field(markField).between(0, view.state.doc.length, (from, to, value) => { out.push({ ...(value.spec.ink as PlacedMark), from, to }); });
  return out;
}

/** Calls `onChange` whenever the text changes, so the marks' places are saved along with it. */
export const inkExtension = (onChange: () => void): Extension => [markField, EditorView.updateListener.of((u) => { if (u.docChanged) onChange(); })];
