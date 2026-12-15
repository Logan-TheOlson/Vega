import { beforeAll, describe, expect, it } from 'vitest';
import * as strokes from '../../../src/lib/strokes';
import manifest from '../manifest.json';
import { parseManifest } from '../../../src/lib/modules/manifest';
import { setHost } from './host';
import { clampH, emptySketch, findSketches, newSketchText, parseSketch, serializeSketch } from './sketch';

beforeAll(() => setHost({ strokes } as never));

const sk = { h: 200, locked: true, bg: { kind: 'dots' as const, size: 28 }, strokes: [{ color: 'accent', w: 2.2, pts: [1, 2, 3.04, 4] }, { color: '#aabbcc', w: 14, hl: true, pts: [0, 0, 9, 9] }] };

describe('sketch blocks', () => {
  it('round-trips through its one-line body', () => {
    const body = serializeSketch(sk);
    expect(body).not.toContain('\n');
    expect(parseSketch(body)).toEqual({ ...sk, strokes: [{ ...sk.strokes[0], pts: [1, 2, 3, 4] }, sk.strokes[1]] });
  });
  it('shrugs off anything that is not a sketch', () => {
    expect(parseSketch('nonsense')).toEqual(emptySketch());
    expect(parseSketch('{"h":"x","s":[{"p":[1]},null,{"p":[1,2,"a",4]}]}')).toEqual(emptySketch());
    expect(parseSketch('{"h":100,"bg":"grid:3"}').bg).toBeUndefined();
    expect(parseSketch('{"h":100,"bg":"star:20"}').bg).toBeUndefined();
    expect(parseSketch('{"h":100,"bg":"grid:16"}').bg).toEqual({ kind: 'grid', size: 16 });
    expect(clampH(5)).toBe(80);
    expect(clampH(99999)).toBe(1400);
  });
  it('finds blocks among the text, with where their bodies are', () => {
    const doc = `Before\n\n${newSketchText()}\n\nAfter\n\n\`\`\`js\nx\n\`\`\`\n\n${'```sketch\n' + serializeSketch(sk) + '\n```'}`;
    const found = findSketches(doc);
    expect(found).toHaveLength(2);
    expect(doc.slice(found[0].from, found[0].to)).toBe(newSketchText());
    expect(doc.slice(found[1].bodyFrom, found[1].bodyTo)).toBe(serializeSketch(sk));
    expect(found[1].sketch.strokes).toHaveLength(2);
    expect(findSketches('no blocks here')).toEqual([]);
  });
  it('reads an unchanged block once (the same sketch comes back)', () => {
    const doc = newSketchText();
    expect(findSketches(doc)[0].sketch).toBe(findSketches(`text\n\n${doc}`)[0].sketch);
  });
});

describe('the sketch module\'s manifest', () => {
  it('is one the app accepts', () => expect(parseManifest(manifest)).toHaveProperty('ok'));
  it('offers an empty sketch as its starter text, for the fence it owns', () => {
    expect(manifest.widgets).toHaveLength(1);
    expect(manifest.widgets[0].fence).toBe('sketch');
    expect(manifest.widgets[0].starter).toBe(newSketchText());
  });
});

