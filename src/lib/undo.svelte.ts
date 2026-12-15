/** What `take` removed, and the way back. */
export type Removal<T> = { items: T[]; restore: () => void };

/**
 * Takes every item matching `pred` out of a list, in place, and returns them with a `restore` that puts each one back
 * at its old position (or at the end if the list has shrunk since). The items are copies as they were when removed,
 * so an editor that still holds a removed one cannot change what comes back.
 *
 * `list` is a getter, read again at restore time: the owner may have replaced its array in between.
 * Undo is last-in-first-out, so positions are exact whenever restores run in reverse order of the removals.
 */
export function take<T>(list: () => T[], pred: (item: T) => boolean): Removal<T> {
  const found: { item: T; index: number }[] = [];
  const now = list();
  for (let i = now.length - 1; i >= 0; i--) {
    if (!pred(now[i])) continue;
    found.unshift({ item: $state.snapshot(now[i]) as T, index: i });
    now.splice(i, 1);
  }
  return {
    items: found.map((f) => f.item),
    restore() {
      const l = list();
      for (const { item, index } of found) l.splice(Math.min(index, l.length), 0, item);
    }
  };
}
