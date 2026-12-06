import { describe, expect, it } from 'vitest';
import { HEADING_DEFAULTS, normalizeHeadingColors } from './headings';

describe('heading colors', () => {
  it('gives every level its own default', () => {
    expect(HEADING_DEFAULTS).toHaveLength(6);
    expect(new Set(HEADING_DEFAULTS).size).toBe(6);
  });
  it('keeps valid colors and falls back per level for the rest', () => {
    expect(normalizeHeadingColors(['#FF0000', 'red', 5, null, '#12345', '#00ff00'])).toEqual(['#ff0000', HEADING_DEFAULTS[1], HEADING_DEFAULTS[2], HEADING_DEFAULTS[3], HEADING_DEFAULTS[4], '#00ff00']);
    expect(normalizeHeadingColors(null)).toEqual(HEADING_DEFAULTS);
    expect(normalizeHeadingColors('nope')).toEqual(HEADING_DEFAULTS);
  });
});
