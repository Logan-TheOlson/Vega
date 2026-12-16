/** Projects: tasks with a deadline that are done in steps. Pure, so it is easy to test. */
import { addDays, type Step, type Task } from './model';

/** A project is a task that has a step list, even an empty one. */
export const isProject = (t: Task): t is Task & { steps: Step[] } => Array.isArray(t.steps);

export type Progress = { done: number; total: number; pct: number };
export function progress(t: Task): Progress {
  const steps = t.steps ?? [];
  const done = steps.filter((s) => s.done).length;
  return { done, total: steps.length, pct: steps.length ? Math.round((done / steps.length) * 100) : 0 };
}

/** The first step still to do, in the order the steps are listed. */
export const nextStep = (t: Task): Step | undefined => t.steps?.find((s) => !s.done);

export const days = (a: string, b: string) => {
  const t = (v: string) => { const [y, m, d] = v.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86_400_000);
};

/**
 * How a project is doing.
 * - overdue: past its deadline and not finished
 * - behind: a step's own date has passed
 * - tight: fewer days left than steps left (counting today)
 * - ok: anything else
 * Null when it is finished, has no steps yet, or has no deadline to measure against.
 */
export type Status = 'overdue' | 'behind' | 'tight' | 'ok';
export function status(t: Task, today: string): Status | null {
  if (t.done || !t.steps?.length) return null;
  const left = t.steps.filter((s) => !s.done);
  if (!left.length) return null;
  if (t.due && t.due < today) return 'overdue';
  if (left.some((s) => s.due && s.due < today)) return 'behind';
  if (!t.due) return null;
  return days(today, t.due) + 1 < left.length ? 'tight' : 'ok';
}

export const STATUS_LABEL: Record<Status, string> = { overdue: 'Overdue', behind: 'Behind', tight: 'Tight', ok: 'On track' };

/** Un-finished steps with a date, across all projects. */
export type StepRef = { task: Task; step: Step };
export function datedSteps(tasks: Task[]): StepRef[] {
  return tasks.flatMap((task) => (task.done ? [] : (task.steps ?? []).filter((s) => !s.done && s.due).map((step) => ({ task, step }))));
}

/**
 * Dates for `count` steps spread evenly over the days from `from` to `due`, the last one landing on the deadline
 * (5 steps over 10 days: every second day). Null when the deadline has already passed, or there are no steps.
 */
export function spreadDates(count: number, from: string, due: string): string[] | null {
  if (count < 1 || due < from) return null;
  const span = days(from, due);
  return Array.from({ length: count }, (_, i) => addDays(from, Math.round((span * (i + 1)) / count)));
}

/**
 * Spreads dates over the steps still to do, in the order listed, from `from` to the deadline. Dates set by hand stay as they are (and
 * finished steps keep theirs); with `force` every step still to do is given a date. Returns whether anything was set.
 */
export function spreadSteps(steps: Step[], from: string, due: string | null, force = false): boolean {
  const todo = steps.filter((s) => !s.done && (force || s.auto || !s.due));
  const dates = due ? spreadDates(todo.length, from, due) : null;
  if (!dates) return false;
  todo.forEach((s, i) => { s.due = dates[i]; s.auto = true; });
  return true;
}
