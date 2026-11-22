import { eventOccurrences, type SubjectEvent, type Task } from './model';

export type TimelineItem =
  | { kind: 'task'; task: Task; date: string }
  | { kind: 'event'; event: SubjectEvent; date: string };

export type TimelineGroup = {
  /** "overdue" or the day (yyyy-mm-dd). */
  key: string;
  overdue: boolean;
  items: TimelineItem[];
};

const addDays = (key: string, n: number) => {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

/**
 * Tasks and dates in one chronological list: late tasks first, then each day from today through
 * `days` days ahead that has anything on it. A day lists its dates (all-day ones, then by time),
 * then its tasks. Finished tasks are left out.
 */
export function buildTimeline(tasks: Task[], events: SubjectEvent[], today: string, days: number): TimelineGroup[] {
  const groups: TimelineGroup[] = [];

  const late = tasks
    .filter((t) => !t.done && t.due && t.due < today)
    .toSorted((a, b) => a.due!.localeCompare(b.due!) || b.created - a.created);
  if (late.length) groups.push({ key: 'overdue', overdue: true, items: late.map((task) => ({ kind: 'task', task, date: task.due! })) });

  const end = addDays(today, days);
  const byDay = new Map<string, TimelineItem[]>();
  const push = (date: string, item: TimelineItem) => byDay.set(date, [...(byDay.get(date) ?? []), item]);

  for (const event of events) for (const date of eventOccurrences(event, today, end)) push(date, { kind: 'event', event, date });
  for (const task of tasks) if (!task.done && task.due && task.due >= today && task.due <= end) push(task.due, { kind: 'task', task, date: task.due });

  const rank = (i: TimelineItem) => (i.kind === 'event' ? (i.event.time ? 1 : 0) : 2);
  for (const date of [...byDay.keys()].sort()) {
    const items = byDay.get(date)!.toSorted((a, b) => {
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (a.kind === 'event' && b.kind === 'event') return (a.event.time ?? '').localeCompare(b.event.time ?? '') || a.event.title.localeCompare(b.event.title);
      if (a.kind === 'task' && b.kind === 'task') return b.task.created - a.task.created;
      return 0;
    });
    groups.push({ key: date, overdue: false, items });
  }
  return groups;
}
