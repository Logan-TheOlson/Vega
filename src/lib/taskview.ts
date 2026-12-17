import { formatDue, type Subject, type Task } from './model';
import { isProject } from './project';

export type Show = 'active' | 'all' | 'done';
export type SortBy = 'subject' | 'due' | 'added' | 'name';
export type GroupBy = 'none' | 'subject' | 'due';
export type Group = { key: string; label: string; color?: string; overdue: boolean; tasks: Task[] };

/** The key of the group holding tasks with no subject (grouped by subject) or no due day (grouped by due day), and the subject filter for unassigned tasks. */
export const NONE = '__none';

export type ViewOptions = {
  show: Show;
  sort: SortBy;
  desc: boolean;
  group: GroupBy;
  /** Show only this subject's tasks (a single subject's page). */
  subjectId?: string | null;
  /** On the all-tasks page: '' for any subject, NONE for unassigned, or one subject's id. */
  subjectFilter?: string;
  /** Show only tasks due this day (or with an undone step due then). */
  date?: string | null;
  /** Lowercased search text, matched against title and description. */
  query?: string;
  /** The task being edited stays visible even if an edit would filter it out. */
  keepOpen?: string | null;
  today: string;
};

export type TaskView = { tasks: Task[]; groups: Group[] | null; sort: SortBy; group: GroupBy };

/** Which tasks to show, in what order, and how they are grouped. Sorting or grouping by subject means nothing inside one subject, so those fall back to due day / none. */
export function taskView(all: Task[], subjects: Subject[], o: ViewOptions): TaskView {
  const inSubject = !!o.subjectId;
  const sort: SortBy = inSubject && o.sort === 'subject' ? 'due' : o.sort;
  const group: GroupBy = inSubject && o.group === 'subject' ? 'none' : o.group;
  const filter = !inSubject && o.subjectFilter && (o.subjectFilter === NONE || subjects.some((s) => s.id === o.subjectFilter)) ? o.subjectFilter : '';

  const rank = (t: Task) => { const i = subjects.findIndex((x) => x.id === t.subjectId); return i < 0 ? subjects.length : i; };
  // Completed tasks always sink to the bottom; tasks without a due day go last when sorting by day.
  const cmp = (a: Task, b: Task): number => {
    const base = Number(a.done) - Number(b.done);
    if (base) return base;
    let r = 0;
    if (sort === 'subject') {
      const d = rank(a) - rank(b);
      if (d) return o.desc ? -d : d;
      if (!a.due && !b.due) return b.created - a.created;
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due.localeCompare(b.due) || b.created - a.created;
    }
    if (sort === 'due') {
      if (!a.due && !b.due) r = b.created - a.created;
      else if (!a.due) return 1;
      else if (!b.due) return -1;
      else r = a.due.localeCompare(b.due) || b.created - a.created;
    } else if (sort === 'added') r = b.created - a.created;
    else r = a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });
    return o.desc ? -r : r;
  };

  const tasks = all
    .filter((t) =>
      t.id === o.keepOpen ||
      ((o.show === 'all' ? true : o.show === 'done' ? t.done : !t.done) &&
        (!inSubject || t.subjectId === o.subjectId) &&
        (!filter || (filter === NONE ? !t.subjectId : t.subjectId === filter)) &&
        (!o.date || t.due === o.date || !!t.steps?.some((x) => !x.done && x.due === o.date)) &&
        (!o.query || `${t.title}\n${t.description}`.toLowerCase().includes(o.query))))
    .toSorted(cmp);

  if (group === 'none') return { tasks, groups: null, sort, group };

  const map = new Map<string, Group>();
  const subject = (id: string | null) => subjects.find((x) => x.id === id);
  for (const t of tasks) {
    const sub = group === 'subject' ? subject(t.subjectId) : undefined;
    const key = group === 'subject' ? (sub?.id ?? NONE) : (t.due ?? NONE);
    let g = map.get(key);
    if (!g) {
      g = { key, label: group === 'subject' ? (sub?.name ?? 'No subject') : t.due ? formatDue(t.due) : 'No due date', color: sub?.color, overdue: false, tasks: [] };
      map.set(key, g);
    }
    g.tasks.push(t);
  }
  const groups = [...map.values()];
  for (const g of groups) g.overdue = group === 'due' && g.key !== NONE && g.key < o.today && g.tasks.some((t) => !t.done);
  // Groups follow the sidebar order (subjects) or the calendar (dates); "none" always goes last.
  const idx = (g: Group) => subjects.findIndex((x) => x.id === g.key);
  const rest = groups.filter((g) => g.key !== NONE).sort(group === 'subject' ? (a, b) => idx(a) - idx(b) : (a, b) => a.key.localeCompare(b.key));
  if (o.desc) rest.reverse();
  return { tasks, groups: [...rest, ...groups.filter((g) => g.key === NONE)], sort, group };
}

/** Open Projects that still have a step to do, soonest deadline first (no deadline last). */
export function openProjects(tasks: Task[], limit = Infinity): Task[] {
  return tasks
    .filter((t) => !t.done && isProject(t) && t.steps.length > 0 && t.steps.some((x) => !x.done))
    .sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'))
    .slice(0, limit);
}
