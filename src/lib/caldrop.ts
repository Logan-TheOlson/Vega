import { STEP_MIN, endOf, fromMinutes, type CalItem } from './calendar';
import type { SubjectEvent } from './model';

/** What the pointer is doing on the calendar since it was pressed. Times are minutes from midnight. */
export type Drag =
  | { kind: 'mpan'; y0: number; x0: number; start0: string; rowH: number; moved: boolean }
  | { kind: 'create'; date: string; anchor: number; to: number; moved: boolean }
  | { kind: 'pan'; x0: number; y0: number; top0: number; cursor0: string; colW: number; moved: boolean }
  | { kind: 'move'; ev: SubjectEvent; date: string; occ: string; start: number; len: number; offY: number; x0: number; y0: number; moved: boolean }
  | { kind: 'resize'; ev: SubjectEvent; date: string; start: number; end: number; moved: boolean }
  | { kind: 'chip'; item: CalItem; x: number; y: number; x0: number; y0: number; moved: boolean; over: string | null };

/** A stretch of one day in the time grid. */
export type Spot = { date: string; start: number; end: number };
/** The day, time and end a repeating date is proposed to take, for the question of which of its dates change. */
export type Proposed = { date: string; time: string | null; endTime: string | null };

/** What letting go of a drag asks for. The screen then turns a `Spot` or a day cell into where the small window goes. */
export type DropAction =
  | { kind: 'new'; spot: Spot }
  | { kind: 'open'; eventId: string; occurrence: string; spot: Spot }
  /** A repeating date was moved or stretched: ask which of its dates this applies to. */
  | { kind: 'ask'; eventId: string; occurrence: string; at: Spot | { cell: string }; proposed: Proposed }
  | { kind: 'move'; eventId: string; to: { date?: string; time?: string | null; endTime?: string | null } }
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
      if (!d.moved) return { kind: 'open', eventId: d.ev.id, occurrence: d.occ, spot };
      const to = { date: d.date, time: fromMinutes(d.start), endTime: d.ev.endTime ? endOf(d.start + d.len) : null };
      return d.ev.repeat ? { kind: 'ask', eventId: d.ev.id, occurrence: d.occ, at: spot, proposed: to } : { kind: 'move', eventId: d.ev.id, to };
    }
    case 'resize': {
      if (!d.moved) return null;
      const endTime = endOf(d.end);
      return d.ev.repeat
        ? { kind: 'ask', eventId: d.ev.id, occurrence: d.date, at: { date: d.date, start: d.start, end: d.end }, proposed: { date: d.date, time: d.ev.time, endTime } }
        : { kind: 'move', eventId: d.ev.id, to: { endTime } };
    }
    case 'chip': {
      const { item, over } = d;
      if (!d.moved || !over || over === item.date) return null;
      if (item.kind !== 'event') return { kind: 'due', taskId: item.task.id, stepId: item.kind === 'step' ? item.step.id : null, date: over };
      const e = item.event;
      return e.repeat
        ? { kind: 'ask', eventId: e.id, occurrence: item.date, at: { cell: over }, proposed: { date: over, time: e.time, endTime: e.endTime ?? null } }
        : { kind: 'move', eventId: e.id, to: { date: over } };
    }
    default:
      return null;
  }
}

/** The small window the calendar can show, without where it sits: to make a date (with a start day and, if timed, its stretch), or to edit one (with the changes a drag proposed for a repeating date). */
export type CalDialog =
  | { eventId: string; occurrence: string; proposed?: Proposed }
  | { date: string; time: string | null; endTime: string | null };
/** What the window sits beside: a stretch of a day in the time grid, or a day cell in the month. */
export type Beside = Spot | { cell: string };

/** The window a drop asks for, and what it sits beside; null when the drop is not a window (a move or a due day goes straight to the store). */
export function dialogFor(a: DropAction): { dialog: CalDialog; beside: Beside } | null {
  switch (a.kind) {
    case 'new': return { dialog: { date: a.spot.date, time: fromMinutes(a.spot.start), endTime: endOf(a.spot.end) }, beside: a.spot };
    case 'open': return { dialog: { eventId: a.eventId, occurrence: a.occurrence }, beside: a.spot };
    case 'ask': return { dialog: { eventId: a.eventId, occurrence: a.occurrence, proposed: a.proposed }, beside: a.at };
    default: return null;
  }
}
