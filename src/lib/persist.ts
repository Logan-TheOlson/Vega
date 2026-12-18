/** Small settings kept on this computer (the browser's localStorage), under one set of names. Every call is safe: a
 *  store that is missing or full just means the value is not remembered. */

export const KEYS = {
  typewriter: 'vega.typewriter',
  autosave: 'vega.autosave',
  sky: 'vega.sky',
  theme: 'vega.theme',
  layout: 'vega.layout.v1',
  layoutLocked: 'vega.layout.locked',
  layoutCollapsed: 'vega.layout.collapsed',
  layoutRev: 'vega.layout.rev',
  seenVersion: 'vega.seenVersion',
  updateCheck: 'vega.updateCheck',
  autoUpdateCheck: 'vega.autoUpdateCheck',
  notesListOpen: 'vega.notes.listOpen',
  lastNote: 'vega.lastNote',
  notesTree: 'vega.notes.tree.v1',
  calendarView: 'vega.calendar.view',
  cloudAutosync: 'vega.cloud.autosync',
  cloudSyncPace: 'vega.cloud.syncpace',
  tab: 'vega.tab',
  subject: 'vega.subject',
  sidebar: 'vega.sidebar',
  tasksView: 'vega.view.v2',
  tasksCollapsed: 'vega.collapsed',
  snippets: 'vega.snippets.v3',
  snippetsOld: ['vega.snippets.v2', 'vega.snippets.v1'],
  snippetsSeen: 'vega.snippets.seenIds',
  snippetsRevised: 'vega.snippets.revised'
} as const;

/** The saved text, or null when there is none (or no store). */
export function load(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** Saves text; false if it could not be remembered. */
export function save(key: string, value: string): boolean {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

export function remove(key: string): void {
  try { localStorage.removeItem(key); } catch { /* nothing to forget */ }
}

/** The saved JSON, or `fallback` when there is none or it cannot be read. */
export function loadJson<T>(key: string, fallback: T): T {
  const raw = load(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export function saveJson(key: string, value: unknown): boolean {
  return save(key, JSON.stringify(value));
}
