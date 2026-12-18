import {
  defaultLayout, hidePanel, movePanel, normalizeLayout, resizeColumns, resizeGroups, setActive, showPanel,
  type DropTarget, type Layout, type PanelId
} from './layout';

import { settingsSync } from './settingsSync.svelte';

const KEY = 'vega.layout.v1';
const LOCK_KEY = 'vega.layout.locked';
const COLLAPSED_KEY = 'vega.layout.collapsed';
const REV_KEY = 'vega.layout.rev';
/** Bumped when the default arrangement changes on purpose: layouts saved before it start over from the new default, once. */
const REV = 2;

function load(): Layout {
  try {
    const raw = localStorage.getItem(KEY);
    return raw && localStorage.getItem(REV_KEY) === String(REV) ? normalizeLayout(JSON.parse(raw)) : defaultLayout();
  } catch {
    return defaultLayout(); // unreadable or storage unavailable
  }
}

function loadLocked(): boolean {
  try { return localStorage.getItem(LOCK_KEY) === '1'; } catch { return false; }
}

function loadCollapsed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}

/** The page layout shared by every subject, remembered between launches. */
class LayoutStore {
  layout = $state<Layout>(load());
  /** While locked, the arrangement can't be changed (tabs can still be opened). */
  locked = $state(loadLocked());

  /** Groups folded down to just their tab bar (or, if a whole column is folded, to a thin rail). Works even while locked. */
  collapsed = $state<string[]>(loadCollapsed());

  constructor() {
    settingsSync.register('layout', {
      get: () => ({ layout: $state.snapshot(this.layout), locked: this.locked, collapsed: $state.snapshot(this.collapsed), rev: REV }),
      apply: (v) => {
        const r = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
        this.layout = r.layout && r.rev === REV ? normalizeLayout(r.layout) : defaultLayout();
        this.locked = r.locked === true;
        this.collapsed = Array.isArray(r.collapsed) ? r.collapsed.filter((x): x is string => typeof x === 'string') : [];
        this.#remember();
      }
    });
  }

  /** Keeps this computer's copy up to date, so the next launch looks right before the workspace has been read. */
  #remember() {
    try {
      localStorage.setItem(KEY, JSON.stringify($state.snapshot(this.layout)));
      localStorage.setItem(REV_KEY, String(REV));
      localStorage.setItem(LOCK_KEY, this.locked ? '1' : '0');
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify($state.snapshot(this.collapsed)));
    } catch { /* not remembered */ }
  }

  isCollapsed(groupId: string) { return this.collapsed.includes(groupId); }
  toggleCollapse(groupId: string) {
    this.collapsed = this.isCollapsed(groupId) ? this.collapsed.filter((x) => x !== groupId) : [...this.collapsed, groupId];
    this.#saveCollapsed();
  }
  #saveCollapsed() {
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify($state.snapshot(this.collapsed))); } catch { /* not remembered */ }
    settingsSync.changed();
  }

  toggleLock() {
    this.locked = !this.locked;
    try { localStorage.setItem(LOCK_KEY, this.locked ? '1' : '0'); } catch { /* the lock just won't be remembered */ }
    settingsSync.changed();
  }

  #save() {
    try { localStorage.setItem(KEY, JSON.stringify($state.snapshot(this.layout))); localStorage.setItem(REV_KEY, String(REV)); } catch { /* the layout just won't be remembered */ }
    settingsSync.changed();
    const ids = new Set(this.layout.columns.flatMap((c) => c.groups.map((g) => g.id)));
    if (this.collapsed.some((id) => !ids.has(id))) { this.collapsed = this.collapsed.filter((id) => ids.has(id)); this.#saveCollapsed(); }
  }

  move(panel: PanelId, target: DropTarget) { if (this.locked) return; this.layout = movePanel(this.layout, panel, target); this.#save(); }
  activate(groupId: string, panel: PanelId) { this.layout = setActive(this.layout, groupId, panel); this.#save(); }
  isHidden(panel: PanelId) { return this.layout.hidden.includes(panel); }
  toggle(panel: PanelId) { if (this.locked) return; this.layout = this.isHidden(panel) ? showPanel(this.layout, panel) : hidePanel(this.layout, panel); this.#save(); }
  reset() { if (this.locked) return; this.layout = defaultLayout(); this.collapsed = []; this.#saveCollapsed(); this.#save(); }

  // While a divider is being dragged the sizes update live; they are saved once, when it is let go.
  liveColumns(sizes: number[]) { if (this.locked) return; this.layout = resizeColumns(this.layout, sizes); }
  liveGroups(columnId: string, sizes: number[]) { if (this.locked) return; this.layout = resizeGroups(this.layout, columnId, sizes); }
  commit() { this.#save(); }
}

export const layoutStore = new LayoutStore();
