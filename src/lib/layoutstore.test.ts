import { beforeEach, describe, expect, it, vi } from 'vitest';

// The store reads and writes the browser's localStorage, so give it a small stand-in.
const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, v),
  removeItem: (k: string) => void storage.delete(k)
});

const { layoutStore } = await import('./layout.svelte');
const { visiblePanels } = await import('./layout');

const shape = () => layoutStore.layout.columns.map((c) => c.groups.map((g) => g.panels.join('+')).join('/')).join('|');

beforeEach(() => {
  if (layoutStore.locked) layoutStore.toggleLock();
  layoutStore.reset();
  storage.clear();
});

describe('layout store', () => {
  it('starts with the default layout', () => {
    expect(shape()).toBe('notes|tasks+dates+files');
  });

  it('moves, hides and shows panels, and remembers the layout', () => {
    layoutStore.move('files', { kind: 'split', groupId: 'g2', edge: 'left' });
    expect(shape()).toBe('notes|files|tasks+dates');
    layoutStore.toggle('dates');
    expect(shape()).toBe('notes|files|tasks');
    expect(JSON.parse(storage.get('vega.layout.v1')!).hidden).toEqual(['dates']);
    layoutStore.toggle('dates');
    expect(visiblePanels(layoutStore.layout)).toHaveLength(4);
  });

  it('keeps the lock between launches', () => {
    expect(layoutStore.locked).toBe(false);
    layoutStore.toggleLock();
    expect(layoutStore.locked).toBe(true);
    expect(storage.get('vega.layout.locked')).toBe('1');
    layoutStore.toggleLock();
    expect(storage.get('vega.layout.locked')).toBe('0');
  });

  it('while locked, nothing can rearrange, hide, resize or reset the layout', () => {
    layoutStore.move('files', { kind: 'split', groupId: 'g2', edge: 'left' });
    const arranged = JSON.stringify(layoutStore.layout);
    layoutStore.toggleLock();

    layoutStore.move('notes', { kind: 'tab', groupId: 'g2', index: 0 });
    layoutStore.toggle('tasks');
    layoutStore.liveColumns([5, 1, 1]);
    layoutStore.liveGroups('c1', [1]);
    layoutStore.reset();
    expect(JSON.stringify(layoutStore.layout)).toBe(arranged);
  });

  it('while locked, tabs can still be opened', () => {
    layoutStore.toggleLock();
    layoutStore.activate('g2', 'files');
    expect(layoutStore.layout.columns[1].groups[0].active).toBe('files');
  });

  it('unlocking allows changes again', () => {
    layoutStore.toggleLock();
    layoutStore.toggleLock();
    layoutStore.toggle('files');
    expect(shape()).toBe('notes|tasks+dates');
  });
});
