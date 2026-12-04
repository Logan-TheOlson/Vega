/**
 * The arrangement of a subject page's panels. Panels live in groups (a group shows its panels as tabs),
 * groups are stacked in columns, and columns sit side by side. Everything here is plain data in and
 * out, so it can be tested without a screen.
 */

export type PanelId = 'notes' | 'tasks' | 'dates' | 'files';
export const PANELS: PanelId[] = ['notes', 'tasks', 'dates', 'files'];
export const PANEL_LABELS: Record<PanelId, string> = { notes: 'Notes', tasks: 'Tasks', dates: 'Dates', files: 'Files & links' };

export type Group = { id: string; panels: PanelId[]; active: PanelId; size: number };
export type Column = { id: string; size: number; groups: Group[] };
export type Layout = { columns: Column[]; /** panels the user turned off */ hidden: PanelId[] };

/** Where a dragged panel can be dropped: as a tab in a group, or beside/above/below a group as a new one. */
export type DropTarget =
  | { kind: 'tab'; groupId: string; index: number }
  | { kind: 'split'; groupId: string; edge: 'top' | 'bottom' | 'left' | 'right' };

/** Notes taking three quarters, and one narrower tabbed panel on the right with everything else. */
export function defaultLayout(): Layout {
  return {
    columns: [
      { id: 'c1', size: 3, groups: [{ id: 'g1', panels: ['notes'], active: 'notes', size: 1 }] },
      { id: 'c2', size: 1, groups: [{ id: 'g2', panels: ['tasks', 'dates', 'files'], active: 'tasks', size: 1 }] }
    ],
    hidden: []
  };
}

// JSON, not structuredClone: the app keeps the layout in a reactive object, which structuredClone refuses.
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const isPanel = (x: unknown): x is PanelId => typeof x === 'string' && (PANELS as string[]).includes(x);

/** The next unused id like "g7" or "c4". */
function nextId(layout: Layout, prefix: 'g' | 'c'): string {
  let max = 0;
  const see = (id: string) => { const m = id.match(/^[gc](\d+)$/); if (m) max = Math.max(max, Number(m[1])); };
  for (const c of layout.columns) { see(c.id); for (const g of c.groups) see(g.id); }
  return `${prefix}${max + 1}`;
}

/** Removes empty groups and columns and keeps each group's active tab valid. */
function tidy(layout: Layout): Layout {
  for (const c of layout.columns) {
    c.groups = c.groups.filter((g) => g.panels.length > 0);
    for (const g of c.groups) if (!g.panels.includes(g.active)) g.active = g.panels[0];
  }
  layout.columns = layout.columns.filter((c) => c.groups.length > 0);
  return layout;
}

function find(layout: Layout, groupId: string): { col: Column; ci: number; group: Group; gi: number } | null {
  for (let ci = 0; ci < layout.columns.length; ci++) {
    const gi = layout.columns[ci].groups.findIndex((g) => g.id === groupId);
    if (gi >= 0) return { col: layout.columns[ci], ci, group: layout.columns[ci].groups[gi], gi };
  }
  return null;
}
function findPanel(layout: Layout, panel: PanelId): { group: Group; index: number } | null {
  for (const c of layout.columns) for (const group of c.groups) {
    const index = group.panels.indexOf(panel);
    if (index >= 0) return { group, index };
  }
  return null;
}

/** Moves a panel to a new place. Dropping a lone panel onto itself changes nothing. */
export function movePanel(layout: Layout, panel: PanelId, target: DropTarget): Layout {
  const out = clone(layout);
  const from = findPanel(out, panel);
  const dest = find(out, target.groupId);
  if (!from || !dest) return layout;

  // A group with only this panel can't be split beside itself or have this panel dropped back into it.
  if (from.group.id === dest.group.id && from.group.panels.length === 1) return layout;

  if (target.kind === 'tab' && from.group.id === dest.group.id) {
    // Reordering the tabs of one group.
    const list = from.group.panels;
    list.splice(from.index, 1);
    const at = Math.min(Math.max(target.index > from.index ? target.index - 1 : target.index, 0), list.length);
    list.splice(at, 0, panel);
    from.group.active = panel;
    return out;
  }

  from.group.panels.splice(from.index, 1); // leaves the old group (tidied up below if now empty)

  if (target.kind === 'tab') {
    const at = Math.min(Math.max(target.index, 0), dest.group.panels.length);
    dest.group.panels.splice(at, 0, panel);
    dest.group.active = panel;
  } else if (target.edge === 'top' || target.edge === 'bottom') {
    const half = dest.group.size / 2;
    dest.group.size = half;
    const g: Group = { id: nextId(out, 'g'), panels: [panel], active: panel, size: half };
    dest.col.groups.splice(dest.gi + (target.edge === 'bottom' ? 1 : 0), 0, g);
  } else {
    const half = dest.col.size / 2;
    dest.col.size = half;
    const c: Column = { id: nextId(out, 'c'), size: half, groups: [{ id: nextId(out, 'g'), panels: [panel], active: panel, size: 1 }] };
    out.columns.splice(dest.ci + (target.edge === 'right' ? 1 : 0), 0, c);
  }
  return tidy(out);
}

export function setActive(layout: Layout, groupId: string, panel: PanelId): Layout {
  const out = clone(layout);
  const f = find(out, groupId);
  if (!f || !f.group.panels.includes(panel)) return layout;
  f.group.active = panel;
  return out;
}

export function hidePanel(layout: Layout, panel: PanelId): Layout {
  if (layout.hidden.includes(panel)) return layout;
  const out = clone(layout);
  const f = findPanel(out, panel);
  if (f) f.group.panels.splice(f.index, 1);
  out.hidden.push(panel);
  return tidy(out);
}

/** A panel turned back on joins the last group (the right-most tabs), or starts the page if nothing else is showing. */
export function showPanel(layout: Layout, panel: PanelId): Layout {
  if (!layout.hidden.includes(panel)) return layout;
  const out = clone(layout);
  out.hidden = out.hidden.filter((p) => p !== panel);
  const lastCol = out.columns[out.columns.length - 1];
  if (lastCol) {
    const g = lastCol.groups[lastCol.groups.length - 1];
    g.panels.push(panel);
    g.active = panel;
  } else {
    out.columns.push({ id: 'c1', size: 1, groups: [{ id: 'g1', panels: [panel], active: panel, size: 1 }] });
  }
  return out;
}

/**
 * Moves the boundary between item `i` and item `i + 1` by `delta` (in the same units as the sizes), keeping
 * both at least `min`. Used by the draggable dividers.
 */
export function resizePair(sizes: number[], i: number, delta: number, min: number): number[] {
  if (i < 0 || i >= sizes.length - 1) return sizes;
  const total = sizes[i] + sizes[i + 1];
  const lo = Math.min(min, total / 2);
  const a = Math.min(Math.max(sizes[i] + delta, lo), total - lo);
  const out = [...sizes];
  out[i] = a;
  out[i + 1] = total - a;
  return out;
}

export function resizeColumns(layout: Layout, sizes: number[]): Layout {
  if (sizes.length !== layout.columns.length) return layout;
  const out = clone(layout);
  out.columns.forEach((c, i) => (c.size = sizes[i]));
  return out;
}

export function resizeGroups(layout: Layout, columnId: string, sizes: number[]): Layout {
  const out = clone(layout);
  const col = out.columns.find((c) => c.id === columnId);
  if (!col || col.groups.length !== sizes.length) return layout;
  col.groups.forEach((g, i) => (g.size = sizes[i]));
  return out;
}

/**
 * Makes any stored layout safe to use: drops unknown or repeated panels, empty groups and columns and bad
 * sizes, and makes sure every panel is either shown exactly once or listed as hidden.
 */
export function normalizeLayout(raw: unknown): Layout {
  const seen = new Set<PanelId>();
  const usedIds = new Set<string>();
  const columns: Column[] = [];
  const asSize = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 1);
  const uniqueId = (id: unknown, prefix: 'g' | 'c') => {
    let v = typeof id === 'string' && /^[gc]\d+$/.test(id) && !usedIds.has(id) ? id : '';
    for (let n = 1; !v; n++) if (!usedIds.has(`${prefix}${n}`)) v = `${prefix}${n}`;
    usedIds.add(v);
    return v;
  };

  const r = (raw && typeof raw === 'object' ? raw : {}) as { columns?: unknown; hidden?: unknown };
  for (const c of Array.isArray(r.columns) ? r.columns : []) {
    const groups: Group[] = [];
    for (const g of Array.isArray(c?.groups) ? c.groups : []) {
      const panels = (Array.isArray(g?.panels) ? g.panels : []).filter((p: unknown): p is PanelId => isPanel(p) && !seen.has(p) && !!seen.add(p));
      if (!panels.length) continue;
      groups.push({ id: uniqueId(g.id, 'g'), panels, active: isPanel(g.active) && panels.includes(g.active) ? g.active : panels[0], size: asSize(g.size) });
    }
    if (groups.length) columns.push({ id: uniqueId(c.id, 'c'), size: asSize(c.size), groups });
  }

  const hidden = (Array.isArray(r.hidden) ? r.hidden : []).filter((p: unknown): p is PanelId => isPanel(p) && !seen.has(p));
  const hiddenSet = new Set<PanelId>(hidden);
  const out: Layout = { columns, hidden: [...hiddenSet] };

  // Nothing usable stored at all: start from the default.
  if (!columns.length && !hiddenSet.size) return defaultLayout();

  // A panel missing from both lists (e.g. a layout saved before that panel existed) is brought back
  // as a tab, without taking over as the active one.
  for (const p of PANELS) {
    if (seen.has(p) || hiddenSet.has(p)) continue;
    const lastCol = out.columns[out.columns.length - 1];
    const keep = lastCol?.groups[lastCol.groups.length - 1];
    const [keepId, keepActive] = [keep?.id, keep?.active];
    out.hidden.push(p);
    Object.assign(out, showPanel(out, p)); // returns a copy, so the group is found again by its id
    const same = out.columns.flatMap((c) => c.groups).find((g) => g.id === keepId);
    if (same && keepActive) same.active = keepActive;
  }
  return out;
}

/** Panels that are on the page, in reading order. */
export function visiblePanels(layout: Layout): PanelId[] {
  return layout.columns.flatMap((c) => c.groups.flatMap((g) => g.panels));
}
