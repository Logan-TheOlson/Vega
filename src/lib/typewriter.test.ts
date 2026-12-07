import { describe, expect, it } from 'vitest';
import { normalizeTypewriter, scrollDelta } from './typewriter';

describe('typewriter scrolling', () => {
  it('reads only known modes', () => {
    expect(normalizeTypewriter('middle')).toBe('middle');
    expect(normalizeTypewriter('nope')).toBe('off');
    expect(normalizeTypewriter(undefined)).toBe('off');
  });
  it('does nothing when off', () => expect(scrollDelta('off', 500, 520, 0, 600)).toBe(0));
  it('centers a line in the middle', () => {
    expect(scrollDelta('middle', 490, 510, 0, 600)).toBe(200); // line centre 500, band centre 300
    expect(scrollDelta('middle', 290, 310, 0, 600)).toBe(0);
  });
  it('leaves small differences alone', () => expect(scrollDelta('middle', 295, 315, 0, 600)).toBe(0));
  it('moves a line up near the top or down near the bottom', () => {
    expect(scrollDelta('top', 290, 310, 100, 700)).toBeCloseTo(300 - 128);
    expect(scrollDelta('bottom', 290, 310, 100, 700)).toBeCloseTo(300 - 672);
  });
});
