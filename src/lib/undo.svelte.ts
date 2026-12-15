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

/** The message at the bottom of the window. `undoable` shows an Undo button, which reverses the newest change. */
export type Toast = { id: number; message: string; undoable: boolean };

const KEEP = 50;

/**
 * The changes that can still be reversed, newest first, and the message shown for them. Ctrl+Z and a message's
 * Undo button do the same thing: reverse the newest change, however long ago it was made.
 */
class UndoHistory {
  toast = $state<Toast | null>(null);
  #stack: (() => void)[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;
  #id = 0;

  /** Registers how to reverse a change. With a message, it is shown with an Undo button. */
  record(undo: () => void, message?: string, ms = 6000) {
    this.#stack.push(undo);
    if (this.#stack.length > KEEP) this.#stack.shift();
    if (message) this.#show(message, true, ms);
  }

  /** Shows a message that has nothing to undo. */
  notify(message: string, ms = 6000) { this.#show(message, false, ms); }

  /** Reverses the newest change. Returns whether there was one. */
  undo(): boolean {
    const run = this.#stack.pop();
    if (!run) return false;
    this.dismiss();
    run();
    this.notify('Undone', 1500);
    return true;
  }

  /** Hides the message. The changes stay undoable. */
  dismiss() {
    clearTimeout(this.#timer);
    this.toast = null;
  }

  /** Forgets every change and hides the message: for when what they point at has been replaced. */
  clear() {
    this.#stack = [];
    this.dismiss();
  }

  #show(message: string, undoable: boolean, ms: number) {
    clearTimeout(this.#timer);
    this.toast = { id: ++this.#id, message, undoable };
    this.#timer = setTimeout(() => (this.toast = null), ms);
  }
}

export const history = new UndoHistory();
