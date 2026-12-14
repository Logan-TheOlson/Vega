import { describe, expect, it } from 'vitest';
import { emptyInk, gesture, isLoop, joinInk, parseInk, resolveMark, serializeInk, splitInk, wobble, type InkDoc } from './ink';
import { bounds, cleanStroke, simplify, strokePath, touches } from './strokes';

const doc = (): InkDoc => ({
  v: 1,
  marks: [{ kind: 'hl', color: '#ffee00', from: 0, to: 5, text: 'first' }]
});

describe('saving', () => {
  it('round-trips', () => { expect(parseInk(serializeInk(doc()))).toEqual(doc()); });
  it('is empty when there is nothing', () => { expect(serializeInk(emptyInk())).toBe(''); expect(parseInk('')).toEqual(emptyInk()); });
  it('drops what does not make sense', () => {
    const d = parseInk(JSON.stringify({ marks: [{ kind: 'x', text: 'a', from: 0, to: 1 }, { kind: 'ul', text: 't', from: 3, to: 3 }, { kind: 'ul', text: 'ok', from: 3, to: 5, color: 'red' }] }));
    expect(d.marks).toEqual([{ kind: 'ul', color: 'text', from: 3, to: 5, text: 'ok' }]);
    expect(parseInk('{not json')).toEqual(emptyInk());
  });
  it('keeps box marks, and reads the old circle marks as boxes', () => {
    const m = (kind: string) => ({ kind, color: 'text', from: 0, to: 2, text: 'ab' });
    expect(parseInk(JSON.stringify({ marks: [m('circle'), m('box'), m('star')] })).marks.map((x) => x.kind)).toEqual(['box', 'box']);
  });
  it('lets go of the free drawings older notes held', () => {
    expect(parseInk(JSON.stringify({ v: 1, groups: [{ id: 'a', strokes: [{ pts: [1, 2, 3, 4] }] }], marks: [] }))).toEqual(emptyInk());
  });
  it('reads a stroke or leaves it out', () => {
    expect(cleanStroke({ pts: [1] })).toBeNull();
    expect(cleanStroke({ pts: [1, 'x'] })).toBeNull();
    expect(cleanStroke({ pts: [1, 2, 3, 4, 5], color: 'red' })).toEqual({ color: 'text', w: 2, pts: [1, 2, 3, 4] });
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

const body = 'first\nsecond line\nthird';
describe('finding places again', () => {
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
