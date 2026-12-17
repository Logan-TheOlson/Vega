/**
 * Svelte action: when the element is inside a dock panel, move it up into the panel's tab strip
 * (the row that holds the "Notes" tab), so a panel's buttons sit on the same line as its name:
 * `'end'` puts them after the tabs, `'start'` before them.
 * Outside a dock it does nothing. The element is removed with the panel.
 */
export function toTabBar(node: HTMLElement, where: 'start' | 'end' = 'end') {
  const group = node.closest<HTMLElement>('[data-group]');
  if (group && 'lone' in group.dataset) return; // a panel alone in its group has no tab row: its buttons stay put
  const host = group?.querySelector<HTMLElement>(where === 'start' ? '.dock-lead' : '.dock-actions');
  if (!host) return;
  host.appendChild(node);
  return { destroy: () => node.remove() };
}
