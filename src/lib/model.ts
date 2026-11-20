export type Task = { id: string; title: string; due: string | null; done: boolean; created: number };
export type Note = { id: string; title: string; body: string; updated: number };
export type Data = { version: number; tasks: Task[]; notes: Note[] };

/** Bump when the stored shape changes, and add a step to `migrations`. */
export const CURRENT_VERSION = 1;

/** migrations[n] upgrades data from version n to n+1. */
const migrations: Record<number, (d: any) => any> = {
  // Files written before versioning existed are treated as version 0.
  0: (d) => ({ ...d, version: 1 }),
};

export function emptyData(): Data {
  return { version: CURRENT_VERSION, tasks: [], notes: [] };
}

/** Parses stored JSON, upgrading it to the current version. Throws on unreadable or too-new data. */
export function parseData(raw: string): Data {
  if (!raw.trim()) return emptyData();
  let d = JSON.parse(raw);
  if (typeof d !== 'object' || d === null) throw new Error('Data file is not an object');
  let v = typeof d.version === 'number' ? d.version : 0;
  if (v > CURRENT_VERSION) throw new Error(`Data was saved by a newer Vega (v${v}); please update.`);
  while (v < CURRENT_VERSION) {
    d = migrations[v](d);
    v = d.version;
  }
  return { version: v, tasks: Array.isArray(d.tasks) ? d.tasks : [], notes: Array.isArray(d.notes) ? d.notes : [] };
}

/** yyyy-mm-dd in local time */
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
