import { describe, expect, it } from 'vitest';
import { advanceDrag, dialogFor, dropAction, type Drag, type Geometry } from './caldrop';
import type { CalItem } from './calendar';
import type { SubjectDate, Step, Task } from './model';

const ev = (extra: Partial<SubjectDate> = {}): SubjectDate => ({ id: 'e', subjectId: 's', title: 'Quiz', date: '2026-12-10', time: '09:00', endTime: '10:00', repeat: null, ...extra });
const weekly = { unit: 'week' as const, every: 1 };
const task = (extra: Partial<Task> = {}): Task => ({ id: 't', title: 'Read', due: '2026-12-10', done: false, created: 1, subjectId: null, description: '', repeat: null, ...extra });
const step: Step = { id: 'st', title: 'Outline', done: false, due: '2026-12-10' };

const create = (anchor: number, to: number, date = '2026-12-10'): Drag => ({ kind: 'create', date, anchor, to, moved: true });
const move = (over: Partial<Extract<Drag, { kind: 'move' }>> = {}): Drag => ({ kind: 'move', ev: ev(), date: '2026-12-11', occ: '2026-12-10', start: 14 * 60, len: 60, offY: 0, x0: 0, y0: 0, moved: true, ...over });
const resize = (over: Partial<Extract<Drag, { kind: 'resize' }>> = {}): Drag => ({ kind: 'resize', ev: ev(), date: '2026-12-10', start: 9 * 60, end: 11 * 60, moved: true, ...over });
const chip = (item: CalItem, over: string | null, moved = true): Drag => ({ kind: 'chip', item, x: 0, y: 0, x0: 0, y0: 0, moved, over });
const eventItem = (e: SubjectDate): CalItem => ({ kind: 'event', key: `${e.id}@${e.date}`, event: e, date: e.date, span: null });

describe('stretching out a new date', () => {
  it('is the stretch that was dragged, whichever way it went', () => {
    expect(dropAction(create(10 * 60, 11 * 60 + 30))).toEqual({ kind: 'new', spot: { date: '2026-12-10', start: 600, end: 690 } });
    expect(dropAction(create(11 * 60 + 30, 10 * 60))).toEqual({ kind: 'new', spot: { date: '2026-12-10', start: 600, end: 690 } });
  });

  it('is an hour from where it was pressed when it was held and let go', () => {
    expect(dropAction(create(10 * 60, 10 * 60 + 15))).toEqual({ kind: 'new', spot: { date: '2026-12-10', start: 600, end: 660 } });
  });

  it('is the last hour of the day when it was pressed too late for a whole hour', () => {
    expect(dropAction(create(23 * 60 + 30, 23 * 60 + 45))).toEqual({ kind: 'new', spot: { date: '2026-12-10', start: 23 * 60, end: 24 * 60 } });
  });
});

describe('dropping a date in the time grid', () => {
  it('opens it when it was only clicked', () => {
    expect(dropAction(move({ moved: false }))).toEqual({ kind: 'open', dateId: 'e', occurrence: '2026-12-10', spot: { date: '2026-12-11', start: 840, end: 900 } });
  });

  it('moves a one-off date to the day and time it was dropped on, keeping the length', () => {
    expect(dropAction(move())).toEqual({ kind: 'move', dateId: 'e', to: { date: '2026-12-11', time: '14:00', endTime: '15:00' } });
  });

  it('gives no end to a date that had none', () => {
    expect(dropAction(move({ ev: ev({ endTime: undefined }) }))).toEqual({ kind: 'move', dateId: 'e', to: { date: '2026-12-11', time: '14:00', endTime: null } });
  });

  it('ends at 23:59 rather than midnight', () => {
    expect(dropAction(move({ start: 23 * 60, len: 60 }))).toMatchObject({ to: { time: '23:00', endTime: '23:59' } });
  });

  it('asks which dates a repeating one applies to', () => {
    expect(dropAction(move({ ev: ev({ repeat: weekly }) }))).toEqual({
      kind: 'ask', dateId: 'e', occurrence: '2026-12-10', at: { date: '2026-12-11', start: 840, end: 900 },
      proposed: { date: '2026-12-11', time: '14:00', endTime: '15:00' }
    });
  });
});

describe('resizing a date', () => {
  it('does nothing when the handle was not moved', () => {
    expect(dropAction(resize({ moved: false }))).toBeNull();
  });

  it('changes only the end of a one-off date', () => {
    expect(dropAction(resize())).toEqual({ kind: 'move', dateId: 'e', to: { endTime: '11:00' } });
  });

  it('ends at 23:59 rather than midnight', () => {
    expect(dropAction(resize({ end: 24 * 60 }))).toEqual({ kind: 'move', dateId: 'e', to: { endTime: '23:59' } });
  });

  it('asks which dates a repeating one applies to, keeping its start', () => {
    expect(dropAction(resize({ ev: ev({ repeat: weekly }) }))).toEqual({
      kind: 'ask', dateId: 'e', occurrence: '2026-12-10', at: { date: '2026-12-10', start: 540, end: 660 },
      proposed: { date: '2026-12-10', time: '09:00', endTime: '11:00' }
    });
  });
});

describe('dropping a chip on a day', () => {
  it('does nothing when it was not moved, was dropped nowhere, or was dropped on its own day', () => {
    expect(dropAction(chip(eventItem(ev()), '2026-12-12', false))).toBeNull();
    expect(dropAction(chip(eventItem(ev()), null))).toBeNull();
    expect(dropAction(chip(eventItem(ev()), '2026-12-10'))).toBeNull();
  });

  it('moves a one-off date to that day', () => {
    expect(dropAction(chip(eventItem(ev()), '2026-12-12'))).toEqual({ kind: 'move', dateId: 'e', to: { date: '2026-12-12' } });
  });

  it('asks which dates a repeating one applies to, pointing at the day cell', () => {
    const e = ev({ repeat: weekly, endTime: undefined });
    expect(dropAction(chip(eventItem(e), '2026-12-12'))).toEqual({
      kind: 'ask', dateId: 'e', occurrence: '2026-12-10', at: { cell: '2026-12-12' },
      proposed: { date: '2026-12-12', time: '09:00', endTime: null }
    });
  });

  it('gives a task or a project step that day as its due day', () => {
    const t = task();
    expect(dropAction(chip({ kind: 'task', key: 't', task: t, date: '2026-12-10' }, '2026-12-12'))).toEqual({ kind: 'due', taskId: 't', stepId: null, date: '2026-12-12' });
    expect(dropAction(chip({ kind: 'step', key: 't/st', task: t, step, date: '2026-12-10' }, '2026-12-12'))).toEqual({ kind: 'due', taskId: 't', stepId: 'st', date: '2026-12-12' });
  });
});

describe('panning', () => {
  it('is not a drop: the view keeps going on its own', () => {
    expect(dropAction({ kind: 'pan', x0: 0, y0: 0, top0: 0, cursor0: '2026-12-10', colW: 100, moved: true })).toBeNull();
    expect(dropAction({ kind: 'mpan', x0: 0, y0: 0, start0: '2026-11-29', rowH: 100, moved: true })).toBeNull();
  });
});

describe('dialogFor', () => {
  it('a new date opens a window with the stretch dragged out, beside that stretch', () => {
    const a = dropAction(create(9 * 60, 11 * 60))!;
    expect(dialogFor(a)).toEqual({ dialog: { date: '2026-12-10', time: '09:00', endTime: '11:00' }, beside: { date: '2026-12-10', start: 540, end: 660 } });
  });
  it('a click opens the date itself; a repeating date moved asks, beside its day cell when it was dragged there', () => {
    const open = dropAction(move({ moved: false }))!;
    expect(dialogFor(open)?.dialog).toEqual({ dateId: 'e', occurrence: '2026-12-10' });
    const ask = dropAction({ kind: 'chip', item: { kind: 'event', date: '2026-12-10', event: ev({ repeat: weekly }) } as CalItem, x: 0, y: 0, x0: 0, y0: 0, moved: true, over: '2026-12-12' })!;
    const w = dialogFor(ask)!;
    expect(w.beside).toEqual({ cell: '2026-12-12' });
    expect(w.dialog).toMatchObject({ dateId: 'e', proposed: { date: '2026-12-12' } });
  });
  it('a move or a due day is not a window', () => {
    expect(dialogFor({ kind: 'move', dateId: 'e', to: { date: '2026-12-12' } })).toBeNull();
    expect(dialogFor({ kind: 'due', taskId: 't', stepId: null, date: '2026-12-12' })).toBeNull();
  });
});

describe('advanceDrag', () => {
  // two day columns, 52px an hour, the first starting at y=100
  const geo = (): Geometry => ({
    colAt: (x) => (x < 100 ? { date: '2026-03-10', top: 100 } : x < 200 ? { date: '2026-03-11', top: 100 } : null),
    colTop: (date) => (date === '2026-03-10' || date === '2026-03-11' ? 100 : null),
    dateAt: (x) => (x < 100 ? '2026-03-10' : null)
  });
  const sd = { id: 'e' } as any;

  it('stretches a new date in the day it began in, snapping to quarter hours', () => {
    const d: any = { kind: 'create', date: '2026-03-10', anchor: 60, to: 60, moved: false };
    advanceDrag(d, { x: 50, y: 100 + 52 * 2 }, geo()); // two hours down: 120 min
    expect(d.to).toBe(120);
    expect(d.moved).toBe(true);
    advanceDrag(d, { x: 150, y: 100 + 52 * 5 }, geo()); // another day: ignored
    expect(d.to).toBe(120);
  });
  it('does not move a date until the pointer has gone a few pixels', () => {
    const d: any = { kind: 'move', ev: sd, date: '2026-03-10', occ: '2026-03-10', start: 540, len: 60, offY: 0, x0: 50, y0: 200, moved: false };
    advanceDrag(d, { x: 52, y: 202 }, geo());
    expect(d.moved).toBe(false);
    advanceDrag(d, { x: 150, y: 100 + 52 * 3 }, geo());
    expect(d).toMatchObject({ moved: true, date: '2026-03-11', start: 180 });
  });
  it('keeps a moved date inside the day', () => {
    const d: any = { kind: 'move', ev: sd, date: '2026-03-10', occ: '', start: 540, len: 120, offY: 0, x0: 0, y0: 0, moved: true };
    advanceDrag(d, { x: 50, y: 100 + 52 * 30 }, geo());
    expect(d.start).toBe(24 * 60 - 120);
  });
  it('stretches the end but never above the start plus a step', () => {
    const d: any = { kind: 'resize', ev: sd, date: '2026-03-10', start: 600, end: 660, moved: false };
    advanceDrag(d, { x: 50, y: 100 + 52 * 12 }, geo());
    expect(d.end).toBe(720);
    advanceDrag(d, { x: 50, y: 100 }, geo());
    expect(d.end).toBe(615);
  });
  it('follows a task chip over the days', () => {
    const d: any = { kind: 'chip', item: {}, x: 0, y: 0, x0: 50, y0: 50, moved: false, over: null };
    advanceDrag(d, { x: 51, y: 51 }, geo());
    expect(d.moved).toBe(false);
    advanceDrag(d, { x: 60, y: 90 }, geo());
    expect(d).toMatchObject({ moved: true, over: '2026-03-10' });
    advanceDrag(d, { x: 300, y: 90 }, geo());
    expect(d.over).toBeNull();
  });
});
