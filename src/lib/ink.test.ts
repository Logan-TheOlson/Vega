import { describe, expect, it } from 'vitest';
import { anchorAt, bounds, emptyInk, externalizeInk, gesture, groupBox, inkImageNames, inlineInk, shiftGroup, isLoop, joinInk, parseInk, resolveAnchor, resolveMark, serializeInk, simplify, splitInk, strokePath, touches, wobble, type InkDoc } from './ink';

const doc = (): InkDoc => ({
  v: 1,
  groups: [{ id: 'g1', anchor: { pos: 6, text: 'second' }, edge: 'l', y: 40, strokes: [{ color: 'accent', w: 2, pts: [0, 0, 10, 10, 20, 5] }] }],
  marks: [{ kind: 'hl', color: '#ffee00', from: 0, to: 5, text: 'first' }]
});

describe('saving', () => {
  it('round-trips', () => { expect(parseInk(serializeInk(doc()))).toEqual(doc()); });
  it('keeps the word a group hangs from, and does without it for older ink', () => {
    const d = doc();
    d.groups[0].at = 7;
    expect(parseInk(serializeInk(d)).groups[0].at).toBe(7);
    expect(parseInk(serializeInk(doc())).groups[0].at).toBeUndefined();
    d.groups[0].at = -3;
    expect(parseInk(serializeInk(d)).groups[0].at).toBeUndefined();
  });
  it('is empty when there is nothing', () => { expect(serializeInk(emptyInk())).toBe(''); expect(parseInk('')).toEqual(emptyInk()); });
  it('drops what does not make sense', () => {
    const bad = JSON.stringify({ groups: [{ id: 'a', strokes: [{ pts: [1] }, { pts: [1, 'x'] }, { pts: [1, 2, 3, 4], color: 'red' }] }, { id: 5 }], marks: [{ kind: 'x', text: 'a', from: 0, to: 1 }, { kind: 'ul', text: 't', from: 3, to: 3 }] });
    const d = parseInk(bad);
    expect(d.groups).toHaveLength(1);
    expect(d.groups[0].strokes).toEqual([{ color: 'text', w: 2, pts: [1, 2, 3, 4] }]);
    expect(d.marks).toEqual([]);
    expect(parseInk('{not json')).toEqual(emptyInk());
  });
  it('never lets the json end its own comment', () => {
    const d = doc();
    d.marks[0].text = 'a --> b <!-- c';
    const s = serializeInk(d);
    expect(s).not.toContain('-->');
    expect(parseInk(s).marks[0].text).toBe('a --> b <!-- c');
  });
});

describe('in the note file', () => {
  it('goes at the end and comes back out exactly', () => {
    for (const body of ['hello', 'hello\n', 'a\n\nb\n\n', '']) {
      const ink = serializeInk(doc());
      expect(splitInk(joinInk(body, ink))).toEqual({ text: body, ink });
    }
  });
  it('adds nothing without ink', () => { expect(joinInk('x', '')).toBe('x'); expect(splitInk('x')).toEqual({ text: 'x', ink: '' }); });
  it('only reads the last block, and only at the very end', () => {
    expect(splitInk('a\n\n<!-- vega-ink\n{}\n-->\nmore').ink).toBe('');
  });
});

describe('finding places again', () => {
  const body = 'first\nsecond line\n\nthird';
  it('anchors at the start of a line', () => { expect(anchorAt(body, 9)).toEqual({ pos: 6, text: 'second line' }); expect(anchorAt(body, 0)).toEqual({ pos: 0, text: 'first' }); });
  it('keeps the place when nothing moved', () => { expect(resolveAnchor(body, { pos: 6, text: 'second line' })).toBe(6); });
  it('finds the line after text was added above', () => { expect(resolveAnchor('NEW\n' + body, { pos: 6, text: 'second line' })).toBe(10); });
  it('picks the nearest of several', () => { expect(resolveAnchor('ab\nx\nab\nx\nab', { pos: 8, text: 'ab' })).toBe(10); expect(resolveAnchor('ab\nx\nab\nx\nab', { pos: 5, text: 'ab' })).toBe(5); });
  it('is null when the line is gone', () => { expect(resolveAnchor('first\nthird', { pos: 6, text: 'second line' })).toBeNull(); });
  it('does not take the middle of a line', () => { expect(resolveAnchor('the second line', { pos: 4, text: 'second line' })).toBeNull(); });
  it('keeps a blank line where it was', () => { expect(resolveAnchor(body, { pos: 18, text: '' })).toBe(18); expect(resolveAnchor('a', { pos: 18, text: '' })).toBeNull(); });
  it('finds marked text', () => {
    const m = { kind: 'ul' as const, color: 'text', from: 6, to: 12, text: 'second' };
    expect(resolveMark(body, m)).toEqual({ from: 6, to: 12 });
    expect(resolveMark('xx' + body, m)).toEqual({ from: 8, to: 14 });
    expect(resolveMark('nothing', m)).toBeNull();
  });
});

describe('strokes', () => {
  it('simplify keeps the ends and the corners', () => {
    const line = [0, 0, 5, 0.1, 10, 0, 15, 0.05, 20, 0];
    expect(simplify(line)).toEqual([0, 0, 20, 0]);
    expect(simplify([0, 0, 10, 0, 10, 10])).toEqual([0, 0, 10, 0, 10, 10]);
    expect(simplify([1, 2])).toEqual([1, 2]);
  });
  it('draws a path', () => {
    expect(strokePath([])).toBe('');
    expect(strokePath([1, 2])).toBe('M1 2h.01');
    expect(strokePath([0, 0, 4, 4])).toBe('M0 0L4 4');
    expect(strokePath([0, 0, 4, 4, 8, 0])).toBe('M0 0Q4 4 6 2L8 0');
  });
  it('knows what the eraser touches', () => {
    const s = { color: 'text', w: 2, pts: [0, 0, 100, 0] };
    expect(touches(s, 50, 5, 6)).toBe(true);
    expect(touches(s, 50, 20, 6)).toBe(false);
    expect(touches({ ...s, pts: [10, 10] }, 12, 10, 3)).toBe(true);
  });
  it('measures', () => { expect(bounds([1, 5, 9, 2])).toEqual({ x0: 1, y0: 2, x1: 9, y1: 5 }); });
});

const circle = (cx: number, cy: number, r: number, n = 24) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]).flat();
describe('gestures', () => {
  const lh = 24;
  it('a straight flat line is an underline', () => {
    expect(gesture([0, 100, 50, 101, 100, 100], lh, false)?.kind).toBe('underline');
    expect(wobble([0, 0, 50, 1, 100, 0])).toBeLessThan(0.05);
  });
  it('a highlighter sweep is a sweep, even when rough', () => {
    expect(gesture([0, 100, 50, 104, 100, 100], lh, true)?.kind).toBe('sweep');
    expect(gesture([0, 100, 50, 120, 100, 100], lh, true)?.kind).toBe('sweep');
  });
  it('a wobbly pen line is left as a drawing', () => { expect(gesture([0, 100, 30, 120, 60, 90, 100, 110], lh, false)).toBeNull(); });
  it('a short tap is nothing', () => { expect(gesture([0, 0, 5, 0], lh, false)).toBeNull(); expect(gesture([3, 3], lh, true)).toBeNull(); });
  it('a closed loop around a line of text is a circle', () => {
    const loop = [...circle(100, 50, 20), 0, 0].slice(0, -2);
    expect(isLoop(loop)).toBe(true);
    expect(gesture(loop.map((v, i) => (i % 2 ? v : v * 2.5)), lh, false)?.kind).toBe('loop');
  });
  it('a wide flat loop round a few words is a circle, a line out and back is not', () => {
    const wide = circle(100, 50, 52).map((v, i) => (i % 2 ? 50 + (v - 50) / 4 : v));
    expect(gesture(wide, lh, false)?.kind).toBe('loop');
    expect(gesture([0, 0, 50, 1, 100, 0, 50, 1, 1, 0], lh, false)).toBeNull();
  });
  it('a tall loop or an open curve is not', () => {
    expect(gesture(circle(100, 100, 80), lh, false)).toBeNull();
    expect(isLoop(circle(0, 0, 20).slice(0, 30))).toBe(false);
  });
  it('a loop is never a highlight', () => { expect(gesture(circle(100, 50, 12), lh, true)?.kind).toBe('sweep'); });
});

describe('wrapping and boxes', () => {
  it('measures the box round strokes, widths included', () => {
    expect(groupBox({ strokes: [{ color: 'text', w: 2, pts: [0, 0, 10, 20] }] })).toEqual({ x0: -1, y0: -1, x1: 11, y1: 21 });
    expect(groupBox({ strokes: [] })).toEqual({ x0: 0, y0: 0, x1: 0, y1: 0 });
  });
  it('keeps a valid wrap through saving and drops a bad one', () => {
    const g = (wrap: unknown) => ({ id: 'a', anchor: null, edge: 'l', y: 0, wrap, strokes: [{ color: 'text', w: 2, pts: [0, 0, 1, 1] }] });
    const ok = parseInk(JSON.stringify({ v: 1, groups: [g({ side: 'r', w: 120.4, rows: 3 })], marks: [] }));
    expect(ok.groups[0].wrap).toEqual({ side: 'r', w: 120, rows: 3 });
    expect(parseInk(JSON.stringify({ v: 1, groups: [g({ side: 'x', w: 1, rows: 1 })], marks: [] })).groups[0].wrap).toBeUndefined();
  });
  it('keeps a floating picture, measures it, moves it, and finds its name', () => {
    const img = { src: 'images/0123456789abcdef.png', x: 4, y: 6, w: 100, h: 50 };
    const doc = parseInk(JSON.stringify({ v: 1, groups: [{ id: 'p', anchor: null, edge: 'l', y: 0, img, strokes: [] }, { id: 'bad', anchor: null, edge: 'l', y: 0, img: { ...img, src: '../x.png' }, strokes: [] }], marks: [] }));
    expect(doc.groups.map((g) => g.id)).toEqual(['p']);
    expect(groupBox(doc.groups[0])).toEqual({ x0: 4, y0: 6, x1: 104, y1: 56 });
    expect(shiftGroup(doc.groups[0], 10, -2).img).toMatchObject({ x: 14, y: 4 });
    expect(inkImageNames(serializeInk(doc))).toEqual(['0123456789abcdef.png']);
    expect(inkImageNames(undefined)).toEqual([]);
  });
  it('puts floating pictures into a backup and takes them out again', async () => {
    const ink = serializeInk({ v: 1, marks: [], groups: [{ id: 'p', anchor: null, edge: 'l', y: 0, strokes: [], img: { src: 'images/0123456789abcdef.png', x: 0, y: 0, w: 50, h: 50 } }] });
    const inlined = await inlineInk(ink, async () => new Uint8Array([1, 2, 3]));
    expect(inlined).toContain('data:image/png;base64,AQID');
    expect(await inlineInk(ink, async () => null)).toBe(ink); // missing file: left alone
    let saved: Uint8Array | null = null;
    const back = await externalizeInk(inlined, async (mime, bytes) => { saved = bytes; return mime === 'image/png' ? 'fedcba9876543210.png' : null; });
    expect([...saved!]).toEqual([1, 2, 3]);
    expect(back).toContain('images/fedcba9876543210.png');
    expect(back).not.toContain('data:');
  });
});
