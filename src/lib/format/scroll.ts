/**
 * Who a scroll belongs to is decided where it starts: a scroll that began on the note keeps scrolling the note when the pointer
 * moves over a sketch or figure, and one that began on one keeps moving that one. A new scroll is one after a short pause.
 */
/** The CSS selectors of what can own a scroll: each kind of widget registers its own. */
const selectors = new Set<string>();
let owner: Element | null = null, last = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('wheel', (e) => {
    const now = performance.now();
    if (now - last > 250) owner = (selectors.size ? (e.target as Element | null)?.closest?.([...selectors].join(',')) : null) ?? null;
    last = now;
  }, { capture: true, passive: true });
}
/** Makes everything matching `selector` something a scroll can belong to; the returned function undoes that. */
export function registerScrollOwner(selector: string): () => void {
  selectors.add(selector);
  return () => { selectors.delete(selector); };
}
/** Whether the scroll now going on began on `el` (a sketch or a figure's board area). */
export const ownsScroll = (el: Element) => owner === el;
