/**
 * Svelte action: lets a dropdown escape a clipping container (such as the scrolling note toolbar) by placing it with
 * fixed positioning just below its anchor (the nearest `.tb-pop-host` or `.selwrap`), kept inside the window and its toolbar.
 */
export function floatBelow(node: HTMLElement, enabled = true) {
  if (!enabled) return;
  const host = node.closest<HTMLElement>('.tb-pop-host, .selwrap');
  if (!host) return;

  const place = () => {
    const r = host.getBoundingClientRect();
    node.style.position = 'fixed';
    node.style.right = 'auto';
    node.style.bottom = 'auto';
    node.style.margin = '0';
    if (host.classList.contains('selwrap')) {
      // a select's list is as wide as the select, or as wide as its longest option
      node.style.width = 'max-content';
      node.style.minWidth = `${r.width}px`;
      node.style.maxWidth = '300px';
    }
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    // kept inside the window, and inside the toolbar it hangs from (the panel around it can clip a menu that pokes out past its edge)
    const edge = Math.min(window.innerWidth, host.closest('.note-toolbar')?.getBoundingClientRect().right ?? Infinity);
    const left = Math.max(8, Math.min(r.left, edge - w - 8));
    const below = r.bottom + 6;
    const top = below + h > window.innerHeight - 8 && r.top - 6 - h > 8 ? r.top - 6 - h : below;
    node.style.left = `${left}px`;
    node.style.top = `${top}px`;
    // an ancestor with a filter or transform makes "fixed" relative to itself; correct for any difference
    const got = node.getBoundingClientRect();
    if (Math.abs(got.left - left) > 1) node.style.left = `${left - (got.left - left)}px`;
    if (Math.abs(got.top - top) > 1) node.style.top = `${top - (got.top - top)}px`;
  };
  place();
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true); // (a scrolling page moves the anchor; the menu follows it)
  return { destroy: () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); } };
}
