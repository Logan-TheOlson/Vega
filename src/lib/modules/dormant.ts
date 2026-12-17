import type { Loaded } from './loader';

/** What the app knows of a module without having it: the shipped snapshot of the module list (first-party modules). */
export type Known = { id: string; name: string; fences: string[]; icon: string };

/** Why a widget is not live: no module, switched off, still starting, failed to start, or made for a newer app. */
export type DormantState = 'missing' | 'disabled' | 'starting' | 'failed' | 'incompatible';
export type Dormant = { moduleId: string; name: string; icon: string; state: DormantState; error?: string };

const STATE: Record<Loaded['status'], DormantState | null> = { off: 'disabled', loading: 'starting', failed: 'failed', incompatible: 'incompatible', active: null };

/**
 * For every fence a module owns that is not live right now, why. A fence whose module is running (or that another
 * running module owns) is left out. `ready` is whether the installed modules have been read yet: before that a known
 * module is "starting", not "missing". `notes` says something about a module's card (such as that it is being downloaded).
 */
export function dormantFences(list: Loaded[], ready: boolean, known: Known[], notes: Record<string, string> = {}): Map<string, Dormant> {
  const byId = new Map(list.map((m) => [m.id, m]));
  const live = new Set(list.flatMap((m) => (m.status === 'active' ? (m.manifest?.widgets ?? []).map((w) => w.fence) : [])));
  const out = new Map<string, Dormant>();
  const add = (id: string, name: string, icon: string, fences: string[]) => {
    const m = byId.get(id);
    const state = m ? STATE[m.status] : ready ? 'missing' : 'starting';
    if (!state) return;
    for (const f of fences) if (!live.has(f) && !out.has(f)) out.set(f, { moduleId: id, name, icon, state, ...((m?.error ?? notes[id]) && { error: m?.error ?? notes[id] }) });
  };
  for (const k of known) add(k.id, k.name, k.icon, k.fences);
  for (const m of list) if (m.manifest && !known.some((k) => k.id === m.id)) add(m.id, m.manifest.name, m.manifest.icon ?? m.manifest.widgets[0]?.icon ?? '', m.manifest.widgets.map((w) => w.fence));
  return out;
}

/** A fenced block in a note: where it is, its fence name (the word after the backticks) and where its body starts. */
export type Fenced = { from: number; to: number; fence: string };
const BLOCK = /^```([a-z][a-z0-9-]*)[ \t]*\n(?:[^\n]*\n)*?```[ \t]*$/gm;

/** Every fenced block in the text whose fence is one of `fences`. */
export function findFenced(text: string, fences: ReadonlySet<string>): Fenced[] {
  if (!fences.size || !text.includes('```')) return [];
  return [...text.matchAll(BLOCK)].filter((m) => fences.has(m[1])).map((m) => ({ from: m.index!, to: m.index! + m[0].length, fence: m[1] }));
}

/** The line a card shows after the widget's name. */
export const STATE_TEXT: Record<DormantState, string> = {
  missing: 'module not installed',
  disabled: 'module is switched off',
  starting: 'module starting…',
  failed: 'module could not start',
  incompatible: 'needs a newer Vega'
};

/** The button on a card (none while starting or when only an app update helps), and what it does. */
export const STATE_ACTION: Record<DormantState, { label: string; action: 'get' | 'enable' | 'open' } | null> = {
  missing: { label: 'Get module', action: 'get' },
  disabled: { label: 'Enable', action: 'enable' },
  starting: null,
  failed: { label: 'See Modules', action: 'open' },
  incompatible: null
};
