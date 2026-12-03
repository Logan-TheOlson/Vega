/** What needs attention today and in the next few days, across every subject. Pure, so it is easy to test. */
import { eventOccurrences, type SubjectEvent, type Task } from './model';

export type DayPlan = { date: string; events: SubjectEvent[]; tasks: Task[] };
export type TodayView = {
  overdue: Task[];
  today: DayPlan;
  /** The days after today, only those with something on them. */
  upcoming: DayPlan[];
};

/** yyyy-mm-dd plus `n` days, in local time. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

const byTime = (a: SubjectEvent, b: SubjectEvent) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title);
const byDue = (a: Task, b: Task) => (a.due ?? '').localeCompare(b.due ?? '') || b.created - a.created;

export function todayView(tasks: Task[], events: SubjectEvent[], today: string, days = 7): TodayView {
  const open = tasks.filter((t) => !t.done && t.due);
  const plan = (date: string): DayPlan => ({
    date,
    events: events.filter((e) => eventOccurrences(e, date, date).length > 0).sort(byTime),
    tasks: open.filter((t) => t.due === date).sort(byDue)
  });
  const upcoming: DayPlan[] = [];
  for (let i = 1; i <= days; i++) {
    const p = plan(addDays(today, i));
    if (p.events.length || p.tasks.length) upcoming.push(p);
  }
  const overdue = open.filter((t) => t.due! < today).sort(byDue);
  const todayPlan = plan(today);
  return { overdue, today: todayPlan, upcoming };
}
