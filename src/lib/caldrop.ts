import { HOUR_PX, STEP_MIN, endOf, fromMinutes, snap, type CalItem } from './calendar';
import type { SubjectDate } from './model';

/** What the pointer is doing on the calendar since it was pressed. Times are minutes from midnight. */
export type Drag =
  | { kind: 'mpan'; y0: number; x0: number; start0: string; rowH: number; moved: boolean }
  | { kind: 'create'; date: string; anchor: number; to: number; moved: boolean }
  | { kind: 'pan'; x0: number; y0: number; top0: number; cursor0: string; colW: number; moved: boolean }
  | { kind: 'move'; ev: SubjectDate; date: string; occ: string; start: number; len: number; offY: number; x0: number; y0: number; moved: boolean }
  | { kind: 'resize'; ev: SubjectDate; date: string; start: number; end: number; moved: boolean }
  | { kind: 'chip'; item: CalItem; x: number; y: number; x0: number; y0: number; moved: boolean; over: string | null };

/** A stretch of one day in the time grid. */
export type Spot = { date: string; start: number; end: number };
/** The day, time and end a repeating date is proposed to take, for the question of which of its dates change. */
export type Proposed = { date: string; time: string | null; endTime: string | null };

/** What letting go of a drag asks for. The screen then turns a `Spot` or a day cell into where the small window goes. */
export type DropAction =
  | { kind: 'new'; spot: Spot }
  | { kind: 'open'; dateId: string; occurrence: string; spot: Spot }
  /** A repeating date was moved or stretched: ask which of its dates this applies to. */
  | { kind: 'ask'; dateId: string; occurrence: string; at: Spot | { cell: string }; proposed: Proposed }
  | { kind: 'move'; dateId: string; to: { date?: string; time?: string | null; endTime?: string | null } }
  | { kind: 'due'; taskId: string; stepId: string | null; date: string };

/**
 * What happens when a drag is let go, or null if nothing does. Panning is not a drop (the view keeps going by itself),
 * so it gives null too.
 */
export function dropAction(d: Drag): DropAction | null {
  switch (d.kind) {
    case 'create': {
      let a = Math.min(d.anchor, d.to), b = Math.max(d.anchor, d.to);
      if (b - a < STEP_MIN * 2) { a = Math.min(d.anchor, 24 * 60 - 60); b = a + 60; } // just held and let go: an hour
      return { kind: 'new', spot: { date: d.date, start: a, end: b } };
    }
    case 'move': {
      const spot = { date: d.date, start: d.start, end: d.start + d.len };
      if (!d.moved) return { kind: 'open', dateId: d.ev.id, occurrence: d.occ, spot };
      const to = { date: d.date, time: fromMinutes(d.start), endTime: d.ev.endTime ? endOf(d.start + d.len) : null };
      return d.ev.repeat ? { kind: 'ask', dateId: d.ev.id, occurrence: d.occ, at: spot, proposed: to } : { kind: 'move', dateId: d.ev.id, to };
    }
    case 'resize': {
      if (!d.moved) return null;
      const endTime = endOf(d.end);
      return d.ev.repeat
        ? { kind: 'ask', dateId: d.ev.id, occurrence: d.date, at: { date: d.date, start: d.start, end: d.end }, proposed: { date: d.date, time: d.ev.time, endTime } }
        : { kind: 'move', dateId: d.ev.id, to: { endTime } };
    }
    case 'chip': {
      const { item, over } = d;
      if (!d.moved || !over || over === item.date) return null;
      if (item.kind !== 'event') return { kind: 'due', taskId: item.task.id, stepId: item.kind === 'step' ? item.step.id : null, date: over };
      const e = item.event;
      return e.repeat
        ? { kind: 'ask', dateId: e.id, occurrence: item.date, at: { cell: over }, proposed: { date: over, time: e.time, endTime: e.endTime ?? null } }
        : { kind: 'move', dateId: e.id, to: { date: over } };
    }
    default:
      return null;
  }
}

/** The small window the calendar can show, without where it sits: to make a date (with a start day and, if timed, its stretch), or to edit one (with the changes a drag proposed for a repeating date). */
export type CalDialog =
  | { dateId: string; occurrence: string; proposed?: Proposed }
  | { date: string; time: string | null; endTime: string | null };
/** What the window sits beside: a stretch of a day in the time grid, or a day cell in the month. */
export type Beside = Spot | { cell: string };

/** The window a drop asks for, and what it sits beside; null when the drop is not a window (a move or a due day goes straight to the store). */
export function dialogFor(a: DropAction): { dialog: CalDialog; beside: Beside } | null {
  switch (a.kind) {
    case 'new': return { dialog: { date: a.spot.date, time: fromMinutes(a.spot.start), endTime: endOf(a.spot.end) }, beside: a.spot };
    case 'open': return { dialog: { dateId: a.dateId, occurrence: a.occurrence }, beside: a.spot };
    case 'ask': return { dialog: { dateId: a.dateId, occurrence: a.occurrence, proposed: a.proposed }, beside: a.at };
    default: return null;
  }
}

/** Where things are on the screen, as the drag needs to ask it (the component answers from the page; a test from a table). */
export interface Geometry {
  /** The day column under x, and where it starts on screen (`top`) — null outside the drawable days. */
  colAt(x: number): { date: string; top: number } | null;
  /** The top of a given day's column, if it is drawn. */
  colTop(date: string): number | null;
  /** The day cell under the point, if any. */
  dateAt(x: number, y: number): string | null;
}
/** The pointer: where it is, in screen pixels. */
export type Point = { x: number; y: number };

const minutesAt = (top: number, y: number) => ((y - top) / HOUR_PX) * 60;

/**
 * Moves a drag that is about dates and times (not panning) to where the pointer now is: stretching a new date, carrying
 * one, resizing it, or carrying a task chip over the days. Changes `d` in place.
 */
export function advanceDrag(d: Exclude<Drag, { kind: 'pan' | 'mpan' }>, p: Point, g: Geometry): void {
  switch (d.kind) {
    case 'create': {
      const c = g.colAt(p.x);
      if (!c || c.date !== d.date) return; // stretching stays in the day it began in
      d.to = Math.max(0, Math.min(24 * 60, snap(minutesAt(c.top, p.y))));
      d.moved = d.moved || Math.abs(d.to - d.anchor) >= STEP_MIN;
      return;
    }
    case 'move': {
      if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) < 5) return;
      d.moved = true;
      const c = g.colAt(p.x);
      if (!c) return;
      d.date = c.date;
      d.start = Math.max(0, Math.min(24 * 60 - d.len, snap(minutesAt(c.top, p.y - d.offY))));
      return;
    }
    case 'resize': {
      d.moved = true;
      const top = g.colTop(d.date);
      if (top === null) return;
      d.end = Math.max(d.start + STEP_MIN, Math.min(24 * 60, snap(minutesAt(top, p.y))));
      return;
    }
    case 'chip':
      d.x = p.x; d.y = p.y;
      if (!d.moved && Math.hypot(d.x - d.x0, d.y - d.y0) < 5) return;
      d.moved = true;
      d.over = g.dateAt(p.x, p.y);
  }
}
