import { expect, it } from 'vitest';
import { normalizeMinutes } from './autosave';

it('accepts only the offered intervals', () => {
  for (const m of [0, 1, 5, 10, 30, 60]) expect(normalizeMinutes(m)).toBe(m);
  for (const bad of [2, '5', null, undefined, NaN, -1]) expect(normalizeMinutes(bad)).toBe(0);
});
