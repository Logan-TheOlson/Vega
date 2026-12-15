/** Deciding what to hide in a note, and when moving the cursor looks as if it did nothing. Plain text and positions in, answers out. */

export type Span = { from: number; to: number };

/** A heading line with no words yet (`#`, `## `): its marks stay showing until there is something to make a heading of. */
export const headingIsEmpty = (line: string) => /^\s*#{1,6}\s*#*\s*$/.test(line);

/** Whether the quote mark ending at `markEnd` on `line` hides: not while nothing follows it, since there is no quote to see yet. */
export const quoteMarkHides = (line: string, markEnd: number) => /\S/.test(line.slice(markEnd));

/** Whether going from `a` to `b` crossed only hidden text, so the cursor would look as if it had not moved. */
export function crossesOnlyHidden(a: number, b: number, hidden: Span[]): boolean {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  let at = lo;
  if (lo === hi) return false;
  for (const s of [...hidden].sort((x, y) => x.from - y.from)) {
    if (s.to <= at) continue;
    if (s.from > at) return false;
    at = s.to;
    if (at >= hi) return true;
  }
  return false;
}
