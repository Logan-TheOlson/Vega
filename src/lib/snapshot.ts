/**
 * The Snapshot (open Tasks and upcoming Dates, no note text) that the desktop adapters share, and the Inbox of ticks, as
 * pure functions. iNiR reads it as files (docs/adr/0003-inir-file-channel.md); the Windows widgets draw it themselves
 * (docs/adr/0004-windows-widgets.md).
 */
import { addDays, eventOccurrences, type Subject, type SubjectEvent, type Task } from './model';
import { isProject, nextStep } from './project';

export const SNAPSHOT_VERSION = 1;
export const DATES_WINDOW_DAYS = [7, 14, 30] as const;
export const DEFAULT_DATES_WINDOW = 14;

/** An open Task, or the next open step of a Project (then `title` is the step and `project` the Project). */
export type SnapTask = { id: string; stepId: string | null; title: string; project: string | null; due: string | null; dueTime: string | null; subject: string | null; color: string | null };
export type SnapDate = { id: string; title: string; date: string; time: string | null; endTime: string | null; subject: string | null; color: string | null };
export type Snapshot = { version: number; updated: number; today: string; tasks: SnapTask[]; dates: SnapDate[] };

type Source = { subjects: Subject[]; tasks: Task[]; events: SubjectEvent[] };

/** Open Tasks, overdue first then by due day (undated last), and the Dates from `today` for `days` days. No note text. */
export function buildSnapshot(src: Source, today: string, days: number, now: number): Snapshot {
  const subject = new Map(src.subjects.map((s) => [s.id, s]));
  const tag = (id: string | null) => { const s = id ? subject.get(id) : undefined; return { subject: s?.name ?? null, color: s?.color ?? null }; };

  const tasks: SnapTask[] = [];
  for (const t of src.tasks) {
    if (t.done) continue;
    if (isProject(t) && t.steps.length) {
      const step = nextStep(t);
      if (step) tasks.push({ id: t.id, stepId: step.id, title: step.title, project: t.title, due: step.due ?? t.due, dueTime: null, ...tag(t.subjectId) });
    } else {
      tasks.push({ id: t.id, stepId: null, title: t.title, project: null, due: t.due, dueTime: t.due ? (t.dueTime ?? null) : null, ...tag(t.subjectId) });
    }
  }
  const key = (t: SnapTask) => (t.due ?? '9999-99-99') + (t.dueTime ?? '');
  tasks.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));

  const to = addDays(today, days);
  const dates: SnapDate[] = [];
  for (const e of src.events) {
    for (const date of eventOccurrences(e, today, to)) {
      dates.push({ id: e.id, title: e.title, date, time: e.time, endTime: e.time ? (e.endTime ?? null) : null, subject: tag(e.subjectId).subject, color: e.color ?? tag(e.subjectId).color });
    }
  }
  const dkey = (d: SnapDate) => d.date + (d.time ?? '');
  dates.sort((a, b) => (dkey(a) < dkey(b) ? -1 : dkey(a) > dkey(b) ? 1 : 0));

  return { version: SNAPSHOT_VERSION, updated: now, today, tasks, dates };
}

/** A tick recorded by the widgets: a Task, or one step of a Project. */
export type Tick = { task: string; step: string | null };

/** The inbox is one JSON object per line. A line that is not a tick is skipped. */
export function parseInbox(text: string): Tick[] {
  const out: Tick[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line);
      if (v && typeof v.task === 'string' && v.task) out.push({ task: v.task, step: typeof v.step === 'string' && v.step ? v.step : null });
    } catch { /* not a tick */ }
  }
  return out;
}

type Ticker = { tasks: Task[]; tick(taskId: string, stepId: string | null): void };

/** Ticks what is still open, through the app's own tick. A Task that is gone or already done is left alone, so a tick read twice counts once. */
export function applyTicks(ticks: Tick[], store: Ticker): number {
  let n = 0;
  for (const k of ticks) {
    const t = store.tasks.find((x) => x.id === k.task);
    if (!t || t.done) continue;
    if (k.step) {
      const s = t.steps?.find((x) => x.id === k.step);
      if (!s || s.done) continue;
    } else if (isProject(t) && t.steps.length) continue; // a Project is ticked by its steps
    store.tick(k.task, k.step);
    n++;
  }
  return n;
}
