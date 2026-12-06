import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import type { MarkKind } from '../ink';

/**
 * The editor's side of ink: the marks drawn on the text (highlight, underline, circle) and the places strokes are
 * attached to. Both are positions in the note, so the editor moves them along as the text changes.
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

// ---------- anchors ----------

/** A line the ink is attached to: where it starts and ends now. Null once the line was deleted. */
export type Spot = { from: number; to: number } | null;
export const setAnchors = StateEffect.define<Map<string, Spot>>();

export const anchorField = StateField.define<Map<string, Spot>>({
  create: () => new Map(),
  update(spots, tr) {
    let next = spots;
    for (const e of tr.effects) if (e.is(setAnchors)) next = e.value;
    if (!tr.docChanged || !next.size) return next;
    const out = new Map<string, Spot>();
    for (const [id, s] of next) {
      if (!s) { out.set(id, null); continue; }
      // The line is gone when a change takes out all of its text along with a line break (and puts nothing back).
      let gone = false;
      tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
        if (!inserted.length && fromA <= s.from && toA >= s.to && (fromA < s.from || toA > s.to)) gone = true;
      });
      out.set(id, gone ? null : { from: tr.changes.mapPos(s.from, 1), to: Math.max(tr.changes.mapPos(s.from, 1), tr.changes.mapPos(s.to, -1)) });
    }
    return out;
  }
});

/** Calls `onMove` whenever the text or the layout changes (so ink can be put back where its line is). */
const watch = (onMove: () => void) => EditorView.updateListener.of((u) => { if (u.docChanged || u.geometryChanged || u.viewportChanged) onMove(); });

export const inkExtension = (onMove: () => void): Extension => [markField, anchorField, watch(onMove)];
