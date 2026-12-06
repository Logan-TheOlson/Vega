import { describe, expect, it } from 'vitest';
import {
  defaultLayout, hidePanel, movePanel, normalizeLayout, resizeColumns, resizeGroups, resizePair, setActive, showPanel,
  type Layout, type PanelId
} from './layout';

/** A compact picture of a layout: columns split by " | ", groups in a column by " / ", tabs by ",". Active tab in caps. */
const pic = (l: Layout) =>
  l.columns.map((c) => c.groups.map((g) => g.panels.map((p) => (p === g.active ? p.toUpperCase() : p)).join(',')).join(' / ')).join(' | ');

describe('default layout', () => {
  it('has notes taking three quarters and one tabbed panel on the right', () => {
    const l = defaultLayout();
    expect(pic(l)).toBe('NOTES | TASKS,dates,files');
    expect(l.columns[0].size / (l.columns[0].size + l.columns[1].size)).toBeCloseTo(3 / 4);
  });
  it('shows every panel exactly once', () => {
    expect(defaultLayout().columns.flatMap((c) => c.groups.flatMap((g) => g.panels)).sort()).toEqual(['dates', 'files', 'notes', 'tasks']);
  });
});

describe('movePanel: tabs', () => {
  it('moves a panel into another group as a tab and makes it the active one', () => {
    const l = movePanel(defaultLayout(), 'dates', { kind: 'tab', groupId: 'g1', index: 1 });
    expect(pic(l)).toBe('notes,DATES | TASKS,files');
  });
  it('puts a tab at the dropped position', () => {
    const l = movePanel(defaultLayout(), 'files', { kind: 'tab', groupId: 'g2', index: 0 });
    expect(pic(l)).toBe('NOTES | FILES,tasks,dates');
  });
  it('reorders tabs inside one group', () => {
    expect(pic(movePanel(defaultLayout(), 'tasks', { kind: 'tab', groupId: 'g2', index: 3 }))).toBe('NOTES | dates,files,TASKS');
    expect(pic(movePanel(defaultLayout(), 'files', { kind: 'tab', groupId: 'g2', index: 0 }))).toBe('NOTES | FILES,tasks,dates');
    expect(pic(movePanel(defaultLayout(), 'tasks', { kind: 'tab', groupId: 'g2', index: 1 }))).toBe('NOTES | TASKS,dates,files'); // dropped where it already is
  });
  it('removes a group that loses its last panel, and a column that loses its last group', () => {
    const l = movePanel(defaultLayout(), 'notes', { kind: 'tab', groupId: 'g2', index: 3 });
    expect(pic(l)).toBe('tasks,dates,files,NOTES');
    expect(l.columns).toHaveLength(1);
  });
});

describe('movePanel: splits', () => {
  it('stacks a panel above or below a group', () => {
    expect(pic(movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g2', edge: 'bottom' }))).toBe('NOTES | TASKS,dates / FILES');
    expect(pic(movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g2', edge: 'top' }))).toBe('NOTES | FILES / TASKS,dates');
  });
  it('makes a new column beside a group', () => {
    expect(pic(movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g2', edge: 'left' }))).toBe('NOTES | FILES | TASKS,dates');
    expect(pic(movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g1', edge: 'right' }))).toBe('NOTES | FILES | TASKS,dates');
    expect(pic(movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g1', edge: 'left' }))).toBe('FILES | NOTES | TASKS,dates');
  });
  it('shares the space of the group it splits', () => {
    const l = movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g2', edge: 'bottom' });
    expect(l.columns[1].groups.map((g) => g.size)).toEqual([0.5, 0.5]);
    const w = movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g2', edge: 'right' });
    expect(w.columns.map((c) => c.size)).toEqual([3, 0.5, 0.5]);
  });
  it('can split a panel out of its own group when the group has other tabs', () => {
    expect(pic(movePanel(defaultLayout(), 'dates', { kind: 'split', groupId: 'g2', edge: 'bottom' }))).toBe('NOTES | TASKS,files / DATES');
  });
  it('does nothing when a lone panel is dropped on itself', () => {
    const l = defaultLayout();
    expect(movePanel(l, 'notes', { kind: 'split', groupId: 'g1', edge: 'right' })).toBe(l);
    expect(movePanel(l, 'notes', { kind: 'tab', groupId: 'g1', index: 0 })).toBe(l);
  });
  it('gives every new group and column a fresh id', () => {
    let l = defaultLayout();
    l = movePanel(l, 'files', { kind: 'split', groupId: 'g2', edge: 'bottom' });
    l = movePanel(l, 'dates', { kind: 'split', groupId: 'g1', edge: 'left' });
    const ids = l.columns.flatMap((c) => [c.id, ...c.groups.map((g) => g.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('does not change the layout it was given', () => {
    const l = defaultLayout();
    const before = JSON.stringify(l);
    movePanel(l, 'files', { kind: 'split', groupId: 'g2', edge: 'left' });
    expect(JSON.stringify(l)).toBe(before);
  });
  it('ignores an unknown target', () => {
    const l = defaultLayout();
    expect(movePanel(l, 'files', { kind: 'tab', groupId: 'nope', index: 0 })).toBe(l);
  });
});

describe('active tab', () => {
  it('switches the active tab of a group', () => {
    expect(pic(setActive(defaultLayout(), 'g2', 'files'))).toBe('NOTES | tasks,dates,FILES');
  });
  it('ignores a panel that is not in the group', () => {
    const l = defaultLayout();
    expect(setActive(l, 'g1', 'files')).toBe(l);
  });
  it('picks a new active tab when the active one leaves', () => {
    expect(pic(movePanel(defaultLayout(), 'tasks', { kind: 'tab', groupId: 'g1', index: 1 }))).toBe('notes,TASKS | DATES,files');
  });
});

describe('show and hide', () => {
  it('hides a panel and remembers it', () => {
    const l = hidePanel(defaultLayout(), 'dates');
    expect(pic(l)).toBe('NOTES | TASKS,files');
    expect(l.hidden).toEqual(['dates']);
  });
  it('drops the group and column when the last panel in them is hidden', () => {
    expect(pic(hidePanel(defaultLayout(), 'notes'))).toBe('TASKS,dates,files');
  });
  it('showing a hidden panel adds it as a tab in the right-most group', () => {
    expect(pic(showPanel(hidePanel(defaultLayout(), 'dates'), 'dates'))).toBe('NOTES | tasks,files,DATES');
  });
  it('can hide everything and bring a panel back', () => {
    let l = defaultLayout();
    for (const p of ['notes', 'tasks', 'dates', 'files'] as PanelId[]) l = hidePanel(l, p);
    expect(l.columns).toEqual([]);
    expect(pic(showPanel(l, 'files'))).toBe('FILES');
  });
  it('hiding twice or showing something visible is harmless', () => {
    const l = hidePanel(defaultLayout(), 'files');
    expect(hidePanel(l, 'files')).toBe(l);
    expect(showPanel(defaultLayout(), 'files')).toEqual(defaultLayout());
  });
});

describe('resizing', () => {
  it('moves the boundary between two neighbours', () => {
    expect(resizePair([2, 1], 0, 0.5, 0.2)).toEqual([2.5, 0.5]);
    expect(resizePair([1, 1, 1], 1, -0.25, 0.2)).toEqual([1, 0.75, 1.25]);
  });
  it('keeps both sides above the minimum', () => {
    const hi = resizePair([2, 1], 0, 5, 0.2);
    expect(hi[0]).toBeCloseTo(2.8);
    expect(hi[1]).toBeCloseTo(0.2);
    const lo = resizePair([2, 1], 0, -5, 0.2);
    expect(lo[0]).toBeCloseTo(0.2);
    expect(lo[1]).toBeCloseTo(2.8);
  });
  it('does nothing for a boundary that does not exist', () => {
    expect(resizePair([1, 1], 1, 0.3, 0.1)).toEqual([1, 1]);
    expect(resizePair([1], 0, 0.3, 0.1)).toEqual([1]);
  });
  it('applies new column and group sizes', () => {
    const l = resizeColumns(defaultLayout(), [3, 1]);
    expect(l.columns.map((c) => c.size)).toEqual([3, 1]);
    const split = movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g2', edge: 'bottom' });
    expect(resizeGroups(split, 'c2', [0.7, 0.3]).columns[1].groups.map((g) => g.size)).toEqual([0.7, 0.3]);
  });
  it('ignores sizes that do not match the layout', () => {
    const l = defaultLayout();
    expect(resizeColumns(l, [1, 1, 1])).toBe(l);
    expect(resizeGroups(l, 'c2', [1, 1])).toBe(l);
  });
});

describe('normalizeLayout', () => {
  it('keeps a good layout as it is', () => {
    expect(normalizeLayout(defaultLayout())).toEqual(defaultLayout());
    const custom = movePanel(defaultLayout(), 'files', { kind: 'split', groupId: 'g2', edge: 'left' });
    expect(normalizeLayout(JSON.parse(JSON.stringify(custom)))).toEqual(custom);
  });
  it('falls back to the default for junk', () => {
    for (const junk of [null, undefined, 42, 'x', [], {}, { columns: 'no' }, { columns: [null, 5] }]) {
      expect(normalizeLayout(junk)).toEqual(defaultLayout());
    }
  });
  it('drops unknown and repeated panels and empty groups', () => {
    const l = normalizeLayout({
      columns: [
        { id: 'c1', size: 1, groups: [{ id: 'g1', panels: ['notes', 'bogus', 'notes', 'tasks'], active: 'tasks', size: 1 }, { id: 'g2', panels: [], active: 'notes', size: 1 }] },
        { id: 'c2', size: 1, groups: [{ id: 'g3', panels: ['tasks', 'dates'], active: 'dates', size: 1 }] }
      ],
      hidden: []
    });
    expect(pic(l)).toBe('notes,TASKS | DATES,files');
  });
  it('repairs bad sizes, bad active tabs and duplicate ids', () => {
    const l = normalizeLayout({
      columns: [
        { id: 'c1', size: -3, groups: [{ id: 'g1', panels: ['notes'], active: 'files', size: 'wide' }] },
        { id: 'c1', size: 0, groups: [{ id: 'g1', panels: ['tasks', 'dates', 'files'], active: 'tasks', size: NaN }] }
      ],
      hidden: []
    });
    expect(l.columns.map((c) => c.size)).toEqual([1, 1]);
    expect(l.columns.flatMap((c) => c.groups.map((g) => g.size))).toEqual([1, 1]);
    expect(l.columns[0].groups[0].active).toBe('notes');
    const ids = l.columns.flatMap((c) => [c.id, ...c.groups.map((g) => g.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('keeps hidden panels hidden, ignores hidden ones that are also shown, and restores forgotten panels', () => {
    const l = normalizeLayout({
      columns: [{ id: 'c1', size: 1, groups: [{ id: 'g1', panels: ['notes', 'tasks'], active: 'notes', size: 1 }] }],
      hidden: ['files', 'tasks', 'nonsense']
    });
    expect(l.hidden).toEqual(['files']);
    expect(pic(l)).toBe('NOTES,tasks,dates'); // "dates" was in neither list, so it comes back as a tab
  });
  it('allows everything to be hidden', () => {
    const l = normalizeLayout({ columns: [], hidden: ['notes', 'tasks', 'dates', 'files'] });
    expect(l.columns).toEqual([]);
    expect(l.hidden).toHaveLength(4);
  });
});

describe('works on reactive objects', () => {
  it('copies a Proxy-wrapped layout, as the app holds it (structuredClone would throw)', () => {
    const proxied = new Proxy(defaultLayout(), {});
    expect(() => structuredClone(proxied)).toThrow();
    expect(pic(movePanel(proxied, 'files', { kind: 'split', groupId: 'g2', edge: 'left' }))).toBe('NOTES | FILES | TASKS,dates');
    expect(pic(hidePanel(proxied, 'dates'))).toBe('NOTES | TASKS,files');
    expect(pic(setActive(proxied, 'g2', 'files'))).toBe('NOTES | tasks,dates,FILES');
  });
});
