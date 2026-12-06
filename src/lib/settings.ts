/**
 * What the workspace's `settings.json` holds and how it is read. The file is plain JSON with one entry per
 * section (theme, layout, snippets…), so a workspace carries its look and behavior with it. Each section is
 * normalized by the module that owns it; this file only handles the envelope and the snippet list's compact form.
 */
import { normalizeSnippets, type Snippet } from './latex/snippets';

export const SETTINGS_VERSION = 1;

/** The sections of a settings file, or null if the text is empty or cannot be used. */
export function parseSettings(text: string): Record<string, unknown> | null {
  if (!text.trim()) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

export function writeSettings(sections: Record<string, unknown>): string {
  return JSON.stringify({ version: SETTINGS_VERSION, ...sections }, null, 2) + '\n';
}

/** Snippets are saved as what differs from the built-ins, so built-ins added later reach every workspace. */
export type SnippetDelta = { added: Snippet[]; changed: Snippet[]; removed: string[] };

const canon = (s: Snippet) => JSON.stringify(Object.keys(s).sort().map((k) => [k, (s as Record<string, unknown>)[k]]));

export function snippetDelta(list: Snippet[], builtIn: Snippet[]): SnippetDelta {
  const base = new Map(builtIn.map((s) => [s.id, s]));
  const have = new Set(list.map((s) => s.id));
  return {
    added: list.filter((s) => !base.has(s.id)),
    changed: list.filter((s) => base.has(s.id) && canon(s) !== canon(base.get(s.id)!)),
    removed: builtIn.filter((s) => !have.has(s.id)).map((s) => s.id)
  };
}

/** The list a delta describes: the user's own snippets first, then the built-ins with the changes and removals applied. */
export function applyDelta(raw: unknown, builtIn: Snippet[]): Snippet[] {
  const d = raw && typeof raw === 'object' ? (raw as Partial<SnippetDelta>) : {};
  const changed = new Map((normalizeSnippets(d.changed) ?? []).map((s) => [s.id, s]));
  const removed = new Set(Array.isArray(d.removed) ? d.removed.filter((x) => typeof x === 'string') : []);
  const ids = new Set(builtIn.map((s) => s.id));
  const added = (normalizeSnippets(d.added) ?? []).filter((s) => !ids.has(s.id));
  return [...added, ...builtIn.filter((s) => !removed.has(s.id)).map((s) => changed.get(s.id) ?? s)];
}
