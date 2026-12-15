import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { history, take } from './undo.svelte';

type Item = { id: string; done?: boolean };
const ids = (l: Item[]) => l.map((x) => x.id);
const make = (...s: string[]): Item[] => s.map((id) => ({ id }));

describe('take', () => {
  it('removes the matching items in place and returns them', () => {
    const list = make('a', 'b', 'c', 'd');
    const r = take(() => list, (x) => x.id === 'b' || x.id === 'd');
    expect(ids(list)).toEqual(['a', 'c']);
    expect(ids(r.items)).toEqual(['b', 'd']);
  });

  it('restores every item to its old position', () => {
    const list = make('a', 'b', 'c', 'd', 'e');
    const r = take(() => list, (x) => x.id === 'b' || x.id === 'e');
    r.restore();
    expect(ids(list)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('removes nothing when nothing matches, and restoring then changes nothing', () => {
    const list = make('a', 'b');
    const r = take(() => list, () => false);
    expect(r.items).toEqual([]);
    r.restore();
    expect(ids(list)).toEqual(['a', 'b']);
  });

  it('puts back what the item was when it was removed, not what it became', () => {
    const list: Item[] = [{ id: 'a', done: false }];
    const held = list[0];
    const r = take(() => list, () => true);
    held.done = true; // an open editor still holds the removed object
    r.restore();
    expect(list[0].done).toBe(false);
  });

  it('clamps to the end when the list has shrunk meanwhile', () => {
    const list = make('a', 'b', 'c');
    const r = take(() => list, (x) => x.id === 'c');
    list.length = 0;
    r.restore();
    expect(ids(list)).toEqual(['c']);
  });

  it('restores into the list as it is now, even if the owner swapped the array', () => {
    let list = make('a', 'b', 'c');
    const r = take(() => list, (x) => x.id === 'b');
    list = [...list]; // the owner reassigns its field (a reorder, a reload)
    r.restore();
    expect(ids(list)).toEqual(['a', 'b', 'c']);
  });

  it('undoes removals last-in-first-out', () => {
    const list = make('a', 'b', 'c', 'd');
    const first = take(() => list, (x) => x.id === 'b');
    const second = take(() => list, (x) => x.id === 'a');
    second.restore();
    first.restore();
    expect(ids(list)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('history', () => {
  beforeEach(() => { vi.useFakeTimers(); history.clear(); });
  afterEach(() => vi.useRealTimers());

  it('a recorded change with a message shows an Undo message, and undo() runs it', () => {
    const ran = vi.fn();
    history.record(ran, 'Task deleted');
    expect(history.toast).toMatchObject({ message: 'Task deleted', undoable: true });
    expect(history.undo()).toBe(true);
    expect(ran).toHaveBeenCalledOnce();
    expect(history.toast).toMatchObject({ message: 'Undone', undoable: false });
  });

  it('a recorded change without a message is undoable but shows nothing', () => {
    const ran = vi.fn();
    history.record(ran);
    expect(history.toast).toBeNull();
    expect(history.undo()).toBe(true);
    expect(ran).toHaveBeenCalledOnce();
  });

  it('a plain notice is not undoable', () => {
    history.notify('Saved');
    expect(history.toast).toMatchObject({ message: 'Saved', undoable: false });
    expect(history.undo()).toBe(false);
  });

  it('undoes the newest change first, and reports false when none are left', () => {
    const order: number[] = [];
    history.record(() => order.push(1));
    history.record(() => order.push(2));
    history.undo();
    history.undo();
    expect(order).toEqual([2, 1]);
    expect(history.undo()).toBe(false);
  });

  it('keeps the last 50 changes', () => {
    const ran: number[] = [];
    for (let i = 0; i < 55; i++) history.record(() => ran.push(i));
    while (history.undo());
    expect(ran).toHaveLength(50);
    expect(ran[49]).toBe(5);
  });

  it('a message goes away after its time, but its change can still be undone', () => {
    const ran = vi.fn();
    history.record(ran, 'Note deleted');
    vi.advanceTimersByTime(6000);
    expect(history.toast).toBeNull();
    expect(history.undo()).toBe(true);
    expect(ran).toHaveBeenCalledOnce();
  });

  it('a message can ask to stay longer', () => {
    history.notify('Could not save', 10000);
    vi.advanceTimersByTime(9000);
    expect(history.toast).not.toBeNull();
    vi.advanceTimersByTime(1000);
    expect(history.toast).toBeNull();
  });

  it('each message is new, so the screen can animate it', () => {
    history.notify('a');
    const first = history.toast!.id;
    history.notify('b');
    expect(history.toast!.id).not.toBe(first);
  });

  it('dismiss() hides the message and keeps the history', () => {
    const ran = vi.fn();
    history.record(ran, 'Gone');
    history.dismiss();
    expect(history.toast).toBeNull();
    expect(history.undo()).toBe(true);
  });

  it('clear() empties the history and hides the message', () => {
    history.record(vi.fn(), 'Gone');
    history.clear();
    expect(history.toast).toBeNull();
    expect(history.undo()).toBe(false);
  });

  it('a change recorded while undoing is kept (a repeating task ticked again by Undo)', () => {
    const redo = vi.fn();
    history.record(() => history.record(redo, 'Repeats: next one is due Wed'));
    history.undo();
    expect(history.toast).toMatchObject({ message: 'Undone' });
    expect(history.undo()).toBe(true);
    expect(redo).toHaveBeenCalledOnce();
  });
});
