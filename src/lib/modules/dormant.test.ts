import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import known from './known.json';
import sketchManifest from '../../../modules/sketch/manifest.json';
import { dormantFences, findFenced, type Known } from './dormant';
import { EditorView } from '@codemirror/view';
import { dormantDecorations, dormantWidgets, setDormant, toggleText } from './dormantfield';
import type { Loaded } from './loader';

const K: Known[] = [{ id: 'figure', name: 'Figure', fences: ['figure'], icon: 'M1 1' }];
const mod = (id: string, status: Loaded['status'], fences: string[], error?: string): Loaded => ({
  id, version: '1.0.0', enabled: status !== 'off', status, extensions: [], ...(error && { error }),
  manifest: { id, name: id, version: '1.0.0', apiVersion: 1, description: '', widgets: fences.map((fence) => ({ fence, label: fence, icon: 'M2 2', starter: '' })) }
});

describe('the shipped list of known modules', () => {
  const manifests = Object.entries(import.meta.glob('../../../modules/*/manifest.json', { eager: true, import: 'default' })) as [string, typeof sketchManifest & { icon?: string }][];
  it('has every module the app carries, and only those', () => {
    expect(known.map((k) => k.id).sort()).toEqual(manifests.map(([, m]) => m.id).sort());
  });
  it.each(manifests)('matches the manifest of %s', (_path, m) => {
    expect(known.find((k) => k.id === m.id)).toEqual({ id: m.id, name: m.name, fences: (m.widgets ?? []).map((x) => x.fence), icon: m.icon ?? m.widgets[0].icon });
  });
});

describe('dormantFences', () => {
  it('says a known module that is not installed is missing, once the installed ones have been read', () => {
    expect(dormantFences([], true, K).get('figure')).toMatchObject({ moduleId: 'figure', name: 'Figure', state: 'missing' });
  });
  it('says it is starting until they have been read', () => {
    expect(dormantFences([], false, K).get('figure')?.state).toBe('starting');
  });
  it('gives the state of an installed module that is not running, and the error of a failed one', () => {
    const s = (status: Loaded['status'], error?: string) => dormantFences([mod('figure', status, ['figure'], error)], true, K).get('figure');
    expect(s('off')?.state).toBe('disabled');
    expect(s('loading')?.state).toBe('starting');
    expect(s('incompatible')?.state).toBe('incompatible');
    expect(s('failed', 'boom')).toMatchObject({ state: 'failed', error: 'boom' });
  });
  it('leaves out what is running, including a fence another running module owns', () => {
    expect(dormantFences([mod('figure', 'active', ['figure'])], true, K).size).toBe(0);
    expect(dormantFences([mod('other', 'active', ['figure'])], true, K).size).toBe(0);
  });
  it('covers an installed module that is not on the shipped list, from its manifest', () => {
    expect(dormantFences([mod('extra', 'off', ['a', 'b'])], true, []).get('b')).toMatchObject({ moduleId: 'extra', state: 'disabled' });
  });
});

describe('findFenced', () => {
  const text = 'Before\n\n```sketch\n{"h":1}\n```\n\n```js\nx\n```\n\n```figure\nf(x) = x\nA = (1, 2)\n```\n\nAfter';
  it('finds the blocks of the wanted fences, and only those', () => {
    const found = findFenced(text, new Set(['sketch', 'figure']));
    expect(found.map((f) => f.fence)).toEqual(['sketch', 'figure']);
    expect(text.slice(found[0].from, found[0].to)).toBe('```sketch\n{"h":1}\n```');
    expect(text.slice(found[1].from, found[1].to)).toBe('```figure\nf(x) = x\nA = (1, 2)\n```');
  });
  it('ignores a block that is never closed, and other fences', () => {
    expect(findFenced('```sketch\n{}', new Set(['sketch']))).toEqual([]);
    expect(findFenced(text, new Set(['python']))).toEqual([]);
    expect(findFenced(text, new Set())).toEqual([]);
  });
});

describe('the cards in the editor', () => {
  const doc = 'Hello\n\n```sketch\n{"h":240,"s":[]}\n```\n\nBye';
  const info = new Map([['sketch', { moduleId: 'sketch', name: 'Sketch', icon: 'M1 1', state: 'missing' as const }]]);
  const start = () => EditorState.create({ doc, extensions: [dormantWidgets({})] });
  const cards = (s: EditorState) => {
    const out: { from: number; to: number; shown: boolean }[] = [];
    s.field(dormantDecorations).between(0, s.doc.length, (from, to, d) => { out.push({ from, to, shown: d.spec.widget.shown }); });
    return out;
  };
  const block = [doc.indexOf('```sketch'), doc.indexOf('\n\nBye')];

  it('shows nothing until told which widgets are dormant', () => {
    expect(cards(start())).toEqual([]);
  });

  it('stands in for the whole block, and leaves the text alone', () => {
    const s = start().update({ effects: setDormant.of(info) }).state;
    expect(cards(s)).toEqual([{ from: block[0], to: block[1], shown: false }]);
    expect(s.doc.toString()).toBe(doc);
  });

  it('goes away when the widget is live again, and comes back when it is not', () => {
    let s = start().update({ effects: setDormant.of(info) }).state;
    s = s.update({ effects: setDormant.of(new Map()) }).state;
    expect(cards(s)).toEqual([]);
    s = s.update({ effects: setDormant.of(info) }).state;
    expect(cards(s)).toHaveLength(1);
  });

  it('follows edits to the text around it', () => {
    let s = start().update({ effects: setDormant.of(info) }).state;
    s = s.update({ changes: { from: 0, insert: 'More text. ' } }).state;
    expect(cards(s)[0].from).toBe(block[0] + 'More text. '.length);
  });

  it('is skipped over by the caret while it stands in for the text, and not once the text is shown', () => {
    const atomic = (s: EditorState) => {
      let n = 0;
      for (const f of s.facet(EditorView.atomicRanges)) f({ state: s } as EditorView).between(0, s.doc.length, () => { n++; });
      return n;
    };
    let s = start().update({ effects: setDormant.of(info) }).state;
    expect(atomic(s)).toBe(1);
    s = s.update({ effects: toggleText.of(block[0]) }).state;
    expect(cards(s)).toEqual([{ from: block[0], to: block[0], shown: true }]);
    expect(atomic(s)).toBe(0);
    s = s.update({ effects: toggleText.of(block[0]) }).state;
    expect(cards(s)[0].shown).toBe(false);
  });

  it('shows the text of one block and keeps it open while text before it changes', () => {
    let s = start().update({ effects: setDormant.of(info) }).state;
    s = s.update({ effects: toggleText.of(block[0]) }).state.update({ changes: { from: 0, insert: 'xx' } }).state;
    expect(cards(s)).toEqual([{ from: block[0] + 2, to: block[0] + 2, shown: true }]);
  });
});
