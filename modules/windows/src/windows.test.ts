import { describe, expect, it } from 'vitest';
import { KINDS, kind, values } from './catalog';
import { cleanTheme, draw, tickKey } from './faces';
import { Layout } from './layout';
import type { Snapshot } from '../../../src/lib/modules/host';

const tasks = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, stepId: null, title: `Task ${i}`, project: null, due: '2026-12-17', dueTime: null, subject: 'Math', color: '#123456' }));
const snap = (n: number, extra: Partial<Snapshot> = {}): Snapshot => ({ version: 1, updated: 0, today: '2026-12-17', tasks: tasks(n), dates: [], ...extra });
const scene = (o: Record<string, unknown> = {}, s = snap(3), k = 'tasks', pending: string[] = [], pinned = false) => ({ snap: s, kind: k, options: values(kind(k)!, o), pending: new Set(pending), today: s.today, pinned });

describe('values', () => {
  it('fills defaults, clamps and drops what does not fit', () => {
    const v = values(kind('tasks')!, { scale: 500, plate: 'x', size: 'huge', colorMode: 'light', nope: 1, header: false });
    expect(v).toMatchObject({ scale: 160, plate: 60, size: 'medium', colorMode: 'light', header: false });
    expect(v).not.toHaveProperty('nope');
  });
  it('snaps a range to its step', () => { expect(values(kind('tasks')!, { scale: 103 }).scale).toBe(105); });
  it('gives every kind the same look settings', () => {
    for (const k of KINDS) expect(k.options.map((o) => o.key)).toEqual(expect.arrayContaining(['size', 'scale', 'fontScale', 'colorMode', 'plate', 'radius', 'border']));
  });
});

describe('Layout', () => {
  it('adds, changes, moves and removes, and survives a save', () => {
    const l = new Layout();
    const a = l.add('tasks', 'a')!;
    l.add('dates', 'b');
    l.set('a', 'scale', 120);
    l.set('a', 'size', 'bogus');
    l.move('a', 10.4, 20);
    l.pin('a', true);
    l.move('a', 99, 99); // (pinned: stays)
    expect(l.items[0]).toMatchObject({ id: 'a', x: 10, y: 20, pinned: true, options: { scale: 120, size: 'medium' } });
    const again = new Layout(JSON.stringify(l));
    expect(again.items.map((i) => i.id)).toEqual(['a', 'b']);
    again.remove('a');
    expect(again.items.map((i) => i.id)).toEqual(['b']);
    expect(a.kind).toBe('tasks');
  });
  it('never puts a new widget exactly on top of another, even after one was removed', () => {
    const l = new Layout();
    for (const id of ['a', 'b', 'c']) l.add('tasks', id);
    l.remove('a');
    l.add('tasks', 'd');
    l.add('tasks', 'e');
    const spots = l.items.map((i) => `${i.x},${i.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });
  it('ignores a kind it does not have, bad ids, repeats and unreadable text', () => {
    expect(new Layout('nope').items).toEqual([]);
    expect(new Layout(JSON.stringify([{ id: 'a', kind: 'tasks' }, { id: 'a', kind: 'tasks' }, { id: 'b', kind: 'zzz' }, { id: 'Bad Id', kind: 'tasks' }])).items.map((i) => i.id)).toEqual(['a']);
    expect(new Layout().add('zzz')).toBeUndefined();
  });
});

describe('draw', () => {
  it('sizes the window from the size and scale', () => {
    expect(draw(scene({ size: 'small', scale: 100 }))).toMatchObject({ w: 240, h: 180 });
    expect(draw(scene({ size: 'large', scale: 150 }))).toMatchObject({ w: 600, h: 480 });
  });
  it('escapes text and only draws plain colors', () => {
    const s = snap(1);
    s.tasks[0] = { ...s.tasks[0], title: '<img src=x onerror=1>', color: 'red;background:url(x)' };
    const { html } = draw(scene({}, s));
    expect(html).not.toContain('<img');
    expect(html).not.toContain('url(x)');
  });
  it('makes a tick box for a task and marks one waiting out its undo time', () => {
    const t = snap(1).tasks[0];
    expect(draw(scene({}, snap(1))).html).toContain(`data-act="tick:${tickKey(t)}"`);
    expect(draw(scene({}, snap(1), 'tasks', [tickKey(t)])).html).toContain('row done');
  });
  it('leaves out what does not fit and says how many', () => {
    const d = draw(scene({ size: 'small' }, snap(10)));
    expect(d.html).toMatch(/\+\d+ more in Vega/);
    expect((d.html.match(/class="row/g) ?? []).length).toBeLessThan(10);
  });
  it('follows the switches', () => {
    const d = draw(scene({ header: false, openButton: false, dot: false }));
    expect(d.html).not.toContain('class="open"');
    expect(d.html).not.toContain('class="title">T');
    expect(d.html).not.toContain('class="dot"');
  });
  it('shows only the dates inside its look-ahead, and has no tick box on them', () => {
    const dates = [{ id: 'e1', title: 'Soon', date: '2026-12-20', time: null, endTime: null, subject: null, color: null }, { id: 'e2', title: 'Later', date: '2027-01-10', time: null, endTime: null, subject: null, color: null }];
    const { html } = draw(scene({ days: '7' }, snap(0, { dates }), 'dates'));
    expect(html).toContain('Soon');
    expect(html).not.toContain('Later');
    expect(html).not.toContain('tick:');
  });
  it('says so when there is nothing', () => { expect(draw(scene({}, snap(0))).html).toContain('Nothing to do'); });
  it('follows Vega\'s theme by default, and Windows only when told', () => {
    const theme = cleanTheme({ bg: '1, 2, 3', ink: '#abcdef', sub: '#123456', line: '#222', acc: '9, 8, 7', danger: '#f00' });
    const css = draw({ ...scene({}), theme }).css;
    expect(css).toContain('--bg:1, 2, 3');
    expect(css).toContain('--ink:#abcdef');
    expect(css).not.toContain('prefers-color-scheme');
    expect(draw(scene({ colorMode: 'auto' })).css).toContain('prefers-color-scheme');
    expect(draw(scene({ colorMode: 'dark' })).css).not.toContain('prefers-color-scheme');
  });
  it('lets only plain colors into the stylesheet', () => {
    expect(cleanTheme({ ink: 'red;background:url(x)', bg: '1, 2, 3' })).toMatchObject({ ink: '#f2f2f7', bg: '1, 2, 3' });
  });
  it('can be dragged only while it is not pinned, and the pin says which', () => {
    expect(draw(scene({})).html).toContain('data-drag');
    const pinned = draw(scene({}, snap(3), 'tasks', [], true)).html;
    expect(pinned).not.toContain('data-drag');
    expect(pinned).toContain('class="pin on"');
  });
});
