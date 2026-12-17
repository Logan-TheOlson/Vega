import { describe, expect, it } from 'vitest';
import { litPath, moonPhase, phaseName } from './moon';

describe('moonPhase', () => {
  it('is new at the reference new moon and full about two weeks later', () => {
    const f = moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14)));
    expect(Math.min(f, 1 - f)).toBeLessThan(0.01); // (just before 1 is also new: it wraps)
    expect(moonPhase(new Date(Date.UTC(2000, 0, 21, 4, 40)))).toBeCloseTo(0.5, 1);
  });
  it('knows a known full moon (2025-01-13)', () => {
    expect(phaseName(moonPhase(new Date(Date.UTC(2025, 0, 13, 22, 27))))).toBe('Full moon');
  });
  it('stays between 0 and 1, also before the reference date', () => {
    const f = moonPhase(new Date(Date.UTC(1990, 5, 1)));
    expect(f).toBeGreaterThanOrEqual(0);
    expect(f).toBeLessThan(1);
  });
});

describe('litPath', () => {
  it('draws nothing for a new moon and something otherwise', () => {
    expect(litPath(0, 10)).toBe('');
    expect(litPath(0.5, 10)).not.toBe('');
  });
});
