/**
 * Who a scroll belongs to is decided where it starts: a scroll that began on the note keeps scrolling the note when the pointer
 * moves over a sketch or figure, and one that began on one keeps moving that one. A new scroll is one after a short pause.
 */
const OWNERS = '.cm-sketch, .cm-figure-main';
let owner: Element | null = null, last = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('wheel', (e) => {
    const now = performance.now();
    if (now - last > 250) owner = (e.target as Element | null)?.closest?.(OWNERS) ?? null;
    last = now;
  }, { capture: true, passive: true });
}
/** Whether the scroll now going on began on `el` (a sketch or a figure's board area). */
export const ownsScroll = (el: Element) => owner === el;
