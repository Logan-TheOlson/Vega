import {
  defaultLayout, hidePanel, movePanel, normalizeLayout, resizeColumns, resizeGroups, setActive, showPanel,
  type DropTarget, type Layout, type PanelId
} from './layout';

const KEY = 'vega.layout.v1';
const LOCK_KEY = 'vega.layout.locked';

function load(): Layout {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? normalizeLayout(JSON.parse(raw)) : defaultLayout();
  } catch {
    return defaultLayout(); // unreadable or storage unavailable
  }
}

function loadLocked(): boolean {
  try { return localStorage.getItem(LOCK_KEY) === '1'; } catch { return false; }
}

/** The page layout shared by every subject, remembered between launches. */
class LayoutStore {
  layout = $state<Layout>(load());
  /** While locked, the arrangement can't be changed (tabs can still be opened). */
  locked = $state(loadLocked());

  toggleLock() {
    this.locked = !this.locked;
    try { localStorage.setItem(LOCK_KEY, this.locked ? '1' : '0'); } catch { /* the lock just won't be remembered */ }
  }

  #save() {
    try { localStorage.setItem(KEY, JSON.stringify($state.snapshot(this.layout))); } catch { /* the layout just won't be remembered */ }
  }

  move(panel: PanelId, target: DropTarget) { if (this.locked) return; this.layout = movePanel(this.layout, panel, target); this.#save(); }
  activate(groupId: string, panel: PanelId) { this.layout = setActive(this.layout, groupId, panel); this.#save(); }
  isHidden(panel: PanelId) { return this.layout.hidden.includes(panel); }
  toggle(panel: PanelId) { if (this.locked) return; this.layout = this.isHidden(panel) ? showPanel(this.layout, panel) : hidePanel(this.layout, panel); this.#save(); }
  reset() { if (this.locked) return; this.layout = defaultLayout(); this.#save(); }

  // While a divider is being dragged the sizes update live; they are saved once, when it is let go.
  liveColumns(sizes: number[]) { if (this.locked) return; this.layout = resizeColumns(this.layout, sizes); }
  liveGroups(columnId: string, sizes: number[]) { if (this.locked) return; this.layout = resizeGroups(this.layout, columnId, sizes); }
  commit() { this.#save(); }
}

export const layoutStore = new LayoutStore();
