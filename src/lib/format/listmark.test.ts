import { describe, expect, it } from 'vitest';
import { bulletGlyph, letters, numberMark, roman } from './listmark';

describe('list marks', () => {
  it('changes bullets by marker and level', () => {
    expect(bulletGlyph('-', 0)).toBe('•');
    expect(bulletGlyph('-', 4)).toBe('◦');
    expect(bulletGlyph('*', 0)).toBe('✦');
    expect(bulletGlyph('+', 2)).toBe('▫');
  });
  it('writes letters and roman numerals', () => {
    expect([1, 26, 27, 52, 53].map(letters)).toEqual(['a', 'z', 'aa', 'az', 'ba']);
    expect([1, 4, 9, 14, 1994].map(roman)).toEqual(['i', 'iv', 'ix', 'xiv', 'mcmxciv']);
    expect(roman(5000)).toBe('5000');
  });
  it('numbers by delimiter and level', () => {
    expect(numberMark(3, '.', 0)).toBe('3.');
    expect(numberMark(3, '.', 1)).toBe('c.');
    expect(numberMark(3, '.', 2)).toBe('iii.');
    expect(numberMark(2, ')', 0)).toBe('b)');
    expect(numberMark(2, ')', 2)).toBe('2)');
  });
});

import { letterStart as _ls, bulletGlyph as _bg } from './listmark';
describe('lettered start and square bullets', () => {
  it('turns a. / b. into a) / 2) markers', () => {
    expect(_ls('a.')).toEqual({ from: 0, marker: '1)' });
    expect(_ls('  b.')).toEqual({ from: 2, marker: '2)' });
    expect(_ls('word a.')).toBeNull();
    expect(_ls('ab.')).toBeNull();
  });
  it('+ draws squares, not dashes', () => {
    expect(_bg('+', 0)).toBe('■');
  });
});
