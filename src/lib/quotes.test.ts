import { describe, expect, it } from 'vitest';
import { QUOTES, quoteLine } from './quotes';

describe('quotes', () => {
  it('each has words and a name, and is short enough for the line', () => {
    for (const q of QUOTES) { expect(q.text.length).toBeGreaterThan(5); expect(q.by).toBeTruthy(); expect(q.text.length).toBeLessThan(140); }
  });
  it('are not repeated', () => expect(new Set(QUOTES.map((q) => q.text)).size).toBe(QUOTES.length));
  it('picks by seed, including both ends', () => {
    expect(quoteLine(0)).toContain(QUOTES[0].text);
    expect(quoteLine(0.999999)).toContain(QUOTES[QUOTES.length - 1].text);
  });
});
