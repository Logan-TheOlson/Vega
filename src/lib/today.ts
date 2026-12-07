/** What needs attention today and in the next few days, across every subject. Pure, so it is easy to test. */
import { addDays, eventOccurrences, parseKey, type Note, type SubjectEvent, type Task } from './model';
import { datedSteps, type StepRef } from './project';

export type DayPlan = { date: string; events: SubjectEvent[]; tasks: Task[]; /** Project steps with this date. */ steps: StepRef[] };
export type TodayView = {
  overdue: Task[];
  /** Project steps whose date has passed. */
  overdueSteps: StepRef[];
  today: DayPlan;
  /** The days after today, only those with something on them. */
  upcoming: DayPlan[];
};

export { addDays };

const byTime = (a: SubjectEvent, b: SubjectEvent) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title);
const byDue = (a: Task, b: Task) => (a.due ?? '').localeCompare(b.due ?? '') || b.created - a.created;

export function todayView(tasks: Task[], events: SubjectEvent[], today: string, days = 7): TodayView {
  const open = tasks.filter((t) => !t.done && t.due);
  const steps = datedSteps(tasks).sort((a, b) => a.step.due!.localeCompare(b.step.due!) || a.task.title.localeCompare(b.task.title));
  const plan = (date: string): DayPlan => ({
    date,
    events: events.filter((e) => eventOccurrences(e, date, date).length > 0).sort(byTime),
    tasks: open.filter((t) => t.due === date).sort(byDue),
    steps: steps.filter((r) => r.step.due === date)
  });
  const upcoming: DayPlan[] = [];
  for (let i = 1; i <= days; i++) {
    const p = plan(addDays(today, i));
    if (p.events.length || p.tasks.length || p.steps.length) upcoming.push(p);
  }
  const overdue = open.filter((t) => t.due! < today).sort(byDue);
  const todayPlan = plan(today);
  const overdueSteps = steps.filter((r) => r.step.due! < today);
  return { overdue, overdueSteps, today: todayPlan, upcoming };
}

/** A day as the Coming up card shows it: its weekday and date number for the little calendar chip, and a name ("Tomorrow", "Tuesday"). */
export function dayChip(date: string, today: string): { weekday: string; n: number; name: string } {
  const [y, m, d] = date.split('-').map(Number), day = new Date(y, m - 1, d);
  const gap = Math.round((day.getTime() - parseKey(today).getTime()) / 86_400_000);
  return {
    weekday: day.toLocaleDateString(undefined, { weekday: 'short' }), n: d,
    name: gap === 1 ? 'Tomorrow' : gap >= 2 && gap <= 6 ? day.toLocaleDateString(undefined, { weekday: 'long' }) : day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  };
}

/** What is on one day of Coming up, in time order: dates and the tasks due at a time together, then all-day dates and tasks with no time. */
export type DayItem =
  | { kind: 'event'; id: string; title: string; subjectId: string | null; time: string | null; color?: string }
  | { kind: 'task'; id: string; title: string; subjectId: string | null; time: string | null; step: boolean; taskId: string };
export function dayItems(day: DayPlan): DayItem[] {
  const items: DayItem[] = [
    ...day.events.map((e): DayItem => ({ kind: 'event', id: e.id, title: e.title, subjectId: e.subjectId, time: e.time, color: e.color })),
    ...day.tasks.map((t): DayItem => ({ kind: 'task', id: t.id, title: t.title, subjectId: t.subjectId, time: t.dueTime ?? null, step: false, taskId: t.id })),
    ...day.steps.map((r): DayItem => ({ kind: 'task', id: r.step.id, title: r.step.title, subjectId: r.task.subjectId, time: null, step: true, taskId: r.task.id }))
  ];
  const rank = (i: DayItem) => (i.time ? 1 : i.kind === 'event' ? 0 : 2); // all-day dates first, then the timed, then tasks with no time
  return items.sort((a, b) => rank(a) - rank(b) || (a.time ?? '').localeCompare(b.time ?? ''));
}

/** The seven days from today, each with how many dates and tasks (and project steps) fall on it, for the week strip. */
export type WeekDay = { date: string; weekday: string; n: number; events: number; tasks: number; today: boolean };
export function weekStrip(view: TodayView, today: string): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i);
    const plan = i === 0 ? view.today : view.upcoming.find((p) => p.date === date);
    const d = parseKey(date);
    return { date, weekday: d.toLocaleDateString(undefined, { weekday: 'short' }), n: d.getDate(), events: plan?.events.length ?? 0, tasks: (plan?.tasks.length ?? 0) + (plan?.steps.length ?? 0), today: i === 0 };
  });
}

/** The notes touched most recently, at most one per subject (so one busy subject does not fill the list). */
export function recentNotes(notes: Note[], count = 4): Note[] {
  const seen = new Set<string | null>(), out: Note[] = [];
  for (const n of [...notes].sort((a, b) => b.updated - a.updated)) {
    if (seen.has(n.subjectId)) continue;
    seen.add(n.subjectId);
    out.push(n);
    if (out.length === count) break;
  }
  return out;
}

/** How long ago, in a few words: "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", else the date. */
export function ago(then: number, now: number): string {
  const min = Math.floor((now - then) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
