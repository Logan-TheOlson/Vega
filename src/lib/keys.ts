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
