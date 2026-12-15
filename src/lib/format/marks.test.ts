import { describe, expect, it } from 'vitest';
import { crossesOnlyHidden, headingIsEmpty, quoteMarkHides } from './marks';

describe('a heading that has no words yet', () => {
  it('keeps its # showing until there is something to make a heading of', () => {
    expect(headingIsEmpty('#')).toBe(true);
    expect(headingIsEmpty('# ')).toBe(true);
    expect(headingIsEmpty('### ')).toBe(true);
    expect(headingIsEmpty('  ## #')).toBe(true);
    expect(headingIsEmpty('# a')).toBe(false);
    expect(headingIsEmpty('## Title ##')).toBe(false);
  });
});

describe('a quote mark', () => {
  it('hides once something follows it on the line', () => {
    expect(quoteMarkHides('> hello', 1)).toBe(true);
    expect(quoteMarkHides('> > deep', 1)).toBe(true);
    expect(quoteMarkHides('> > deep', 3)).toBe(true);
  });
  it('stays showing while the quote is empty', () => {
    expect(quoteMarkHides('>', 1)).toBe(false);
    expect(quoteMarkHides('> ', 1)).toBe(false);
    expect(quoteMarkHides('> >', 3)).toBe(false);
  });
});

describe('a cursor step across hidden marks', () => {
  const hidden = [{ from: 2, to: 4 }, { from: 4, to: 5 }, { from: 9, to: 11 }];
  it('looks like standing still when only hidden text was crossed', () => {
    expect(crossesOnlyHidden(2, 4, hidden)).toBe(true);
    expect(crossesOnlyHidden(5, 2, hidden)).toBe(true); // either way, and across touching marks
    expect(crossesOnlyHidden(9, 11, hidden)).toBe(true);
  });
  it('is a real move when any visible text was crossed', () => {
    expect(crossesOnlyHidden(1, 2, hidden)).toBe(false);
    expect(crossesOnlyHidden(4, 6, hidden)).toBe(false);
    expect(crossesOnlyHidden(8, 11, hidden)).toBe(false);
  });
  it('is not a move at all when the cursor did not go anywhere', () => {
    expect(crossesOnlyHidden(3, 3, hidden)).toBe(false);
  });
});
