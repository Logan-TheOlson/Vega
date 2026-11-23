/**
 * Svelte action: when the element is inside a dock panel, move it up into the panel's tab strip
 * (the row that holds the "Notes" tab), so a panel's buttons sit on the same line as its name.
 * Outside a dock it does nothing. The element is removed with the panel.
 */
export function toTabBar(node: HTMLElement) {
  const host = node.closest<HTMLElement>('[data-group]')?.querySelector<HTMLElement>('.dock-actions');
  if (!host) return;
  host.appendChild(node);
  return { destroy: () => node.remove() };
}
