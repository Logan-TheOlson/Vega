/**
 * True when single-key shortcuts must stay out of the way: the keystroke is going into a text field,
 * or a full-screen overlay (like the shortcuts list) is open.
 */
export function isTyping(e: Event): boolean {
  const el = e.target as Element | null;
  return !!el?.closest?.('input, textarea, select, [contenteditable="true"]') || !!document.querySelector('.overlay');
}

/** True when Ctrl, Cmd or Alt is held; single-key shortcuts ignore those so browser/OS shortcuts keep working. */
export const hasModifier = (e: KeyboardEvent) => e.ctrlKey || e.metaKey || e.altKey;

/**
 * True when the event passed through an element matching `selector`.
 *
 * Use this, not `event.target.closest(...)`, for "click outside" checks: choosing an item often removes
 * it from the page before the window-level listener runs, and a removed element no longer has a parent.
 * The event's recorded path is fixed when it is dispatched, so it still includes the old ancestors.
 */
export function inside(e: Event, selector: string): boolean {
  return e.composedPath().some((n) => n instanceof Element && n.matches(selector));
}
