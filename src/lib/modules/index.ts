import type { Known } from './dormant';
import type { Loaded } from './loader';

/** One module in the module list (the signed list that comes with the update check). */
export type IndexEntry = {
  id: string; name: string; description: string; version: string; apiVersion: number;
  fences: string[]; icon: string; url: string; sha256: string; size: number; signature: string;
};
export type Index = { counter: number; modules: IndexEntry[] };

/** What the one update check found (see `update_check` in modules_net.rs). */
export type CheckResult = {
  ok: boolean;
  offline: boolean;
  error: string | null;
  app: { version: string; notes: string | null } | null;
  modules: Index | null;
  modulesError: string | null;
};

const nums = (v: string) => v.split('.').map((n) => parseInt(n, 10) || 0);
/** Whether version `a` is newer than version `b` (numbers, not text: 1.10.0 is after 1.9.0). */
export function newerVersion(a: string, b: string): boolean {
  const [x, y] = [nums(a), nums(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** The installed modules the list has a newer version of. They are brought up to date with the next app update, never on their own. */
export function updatesFor(index: Index | null, list: Loaded[]): IndexEntry[] {
  return (index?.modules ?? []).filter((e) => list.some((m) => m.id === e.id && newerVersion(e.version, m.version)));
}

/** A module Vega knows of, installed or not: what a card or a row needs to name it (the rest only when the list has it). */
export type Available = Known & { description: string; size?: number; apiVersion?: number };

/** Every module Vega knows of: the downloaded list's, then those only the shipped snapshot has. The list is newer, so it wins. */
export function knownModules(index: Index | null, shipped: Known[]): Available[] {
  const listed: Available[] = (index?.modules ?? []).map((e) => ({ id: e.id, name: e.name, fences: e.fences, icon: e.icon, description: e.description, size: e.size, apiVersion: e.apiVersion }));
  return [...listed, ...shipped.filter((k) => !listed.some((e) => e.id === k.id)).map((k) => ({ ...k, description: '' }))];
}
