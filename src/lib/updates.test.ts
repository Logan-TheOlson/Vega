import { describe, expect, it } from 'vitest';
import { fraction, shouldCheck } from './updates';

const H = 3_600_000;
describe('shouldCheck', () => {
  it('checks when never checked, or long enough ago', () => {
    expect(shouldCheck(null, 1000)).toBe(true);
    expect(shouldCheck(0, 1 * H)).toBe(true);
    expect(shouldCheck(0, 1 * H - 1)).toBe(false);
  });
  it('treats a clock set back as time to check', () => expect(shouldCheck(10 * H, 5 * H)).toBe(true));
});

describe('fraction', () => {
  it('is how much is done, kept between 0 and 1', () => {
    expect(fraction(50, 200)).toBe(0.25);
    expect(fraction(300, 200)).toBe(1);
    expect(fraction(-5, 200)).toBe(0);
  });
  it('is 0 when the size is not known', () => {
    expect(fraction(50, null)).toBe(0);
    expect(fraction(50, 0)).toBe(0);
  });
});
