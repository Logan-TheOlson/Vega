import { EditorState, Facet } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { moduleSlot } from '../latex/extensions';

describe('the editor slot for modules', () => {
  it('takes a module\'s extensions and drops them again while the editor stays open', () => {
    const flag = Facet.define<string, string[]>({ combine: (v) => [...v] });
    let state = EditorState.create({ extensions: [moduleSlot.of([])] });
    expect(state.facet(flag)).toEqual([]);
    state = state.update({ effects: moduleSlot.reconfigure([flag.of('from a module')]) }).state;
    expect(state.facet(flag)).toEqual(['from a module']);
    state = state.update({ effects: moduleSlot.reconfigure([]) }).state;
    expect(state.facet(flag)).toEqual([]);
  });
});
