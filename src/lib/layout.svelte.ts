import {
  defaultLayout, hidePanel, movePanel, normalizeLayout, resizeColumns, resizeGroups, setActive, showPanel,
  type DropTarget, type Layout, type PanelId
} from './layout';

import { settingsSync } from './settingsSync.svelte';
import { KEYS, load as loadText, loadJson, save, saveJson } from './persist';

/** Bumped when the default arrangement changes on purpose: layouts saved before it start over from the new default, once. */
const REV = 2;

function load(): Layout {
  try {
    const raw = loadText(KEYS.layout);
    return raw && loadText(KEYS.layoutRev) === String(REV) ? normalizeLayout(JSON.parse(raw)) : defaultLayout();
  } catch {
    return defaultLayout(); // unreadable or storage unavailable
  }
}

function loadLocked(): boolean {
  return loadText(KEYS.layoutLocked) === '1';
}

function loadCollapsed(): string[] {
  const v = loadJson<unknown>(KEYS.layoutCollapsed, []);
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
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
    saveJson(KEYS.layout, $state.snapshot(this.layout));
    save(KEYS.layoutRev, String(REV));
    save(KEYS.layoutLocked, this.locked ? '1' : '0');
    saveJson(KEYS.layoutCollapsed, $state.snapshot(this.collapsed));
  }

  isCollapsed(groupId: string) { return this.collapsed.includes(groupId); }
  toggleCollapse(groupId: string) {
    this.collapsed = this.isCollapsed(groupId) ? this.collapsed.filter((x) => x !== groupId) : [...this.collapsed, groupId];
    this.#saveCollapsed();
  }
  #saveCollapsed() {
    saveJson(KEYS.layoutCollapsed, $state.snapshot(this.collapsed));
    settingsSync.changed();
  }

  toggleLock() {
    this.locked = !this.locked;
    save(KEYS.layoutLocked, this.locked ? '1' : '0');
    settingsSync.changed();
  }

  #save() {
    saveJson(KEYS.layout, $state.snapshot(this.layout));
    save(KEYS.layoutRev, String(REV));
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
