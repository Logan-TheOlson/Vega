import { describe, expect, it } from 'vitest';
import { Clock } from './clock.svelte';

describe('Clock', () => {
  it('reads the moment it is asked, so a day passing shows at once', () => {
    let at = new Date(2026, 11, 1, 23, 59);
    const c = new Clock(() => at);
    expect(c.today).toBe('2026-12-01');
    expect(c.minute).toBe(23 * 60 + 59);
    at = new Date(2026, 11, 2, 0, 1);
    expect(c.today).toBe('2026-12-02');
    expect(c.minute).toBe(1);
  });

  it('tick leaves the answer alone and start is safe without a window', () => {
    const c = new Clock(() => new Date(2026, 11, 1, 8, 5));
    c.tick();
    c.start();
    expect([c.today, c.minute]).toEqual(['2026-12-01', 8 * 60 + 5]);
  });
});
