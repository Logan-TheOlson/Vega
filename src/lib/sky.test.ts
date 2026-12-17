import { describe, expect, it } from 'vitest';
import { normalizeSky } from './sky';

describe('normalizeSky', () => {
  it('leaves everything on by default', () => {
    expect(normalizeSky(undefined)).toEqual({ stars: true, shooting: true, constellations: true });
  });
  it('turns off only what is saved as false', () => {
    expect(normalizeSky({ stars: false, shooting: 0, constellations: true })).toEqual({ stars: false, shooting: true, constellations: true });
  });
});
