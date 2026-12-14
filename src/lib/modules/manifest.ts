/** A kind of widget a module adds, and the Insert-menu entry for it. */
export type WidgetDecl = {
  /** The name after the three backticks that marks this widget in a note's text; each belongs to one module. */
  fence: string;
  label: string;
  /** An SVG path (24 by 24, drawn as a line icon). */
  icon: string;
  /** The text put in the note when the entry is chosen; it starts with the widget's fence. */
  starter: string;
};

/** What a module declares about itself, in its `manifest.json`. */
export type Manifest = { id: string; name: string; version: string; apiVersion: number; description: string; widgets: WidgetDecl[] };

const ID = /^[a-z][a-z0-9-]{0,39}$/;
const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const FENCE = /^[a-z][a-z0-9-]{0,29}$/;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]{1,600}$/;

/** Reads a manifest; the text of the problem when it is not usable (a module with a bad manifest is not started). */
export function parseManifest(raw: unknown): { ok: Manifest } | { error: string } {
  const m = raw as Record<string, unknown> | null;
  if (!m || typeof m !== 'object') return { error: 'It has no manifest.' };
  if (typeof m.id !== 'string' || !ID.test(m.id)) return { error: 'The manifest has no valid id.' };
  if (typeof m.version !== 'string' || !VERSION.test(m.version)) return { error: 'The manifest has no valid version.' };
  if (typeof m.name !== 'string' || !m.name.trim() || m.name.length > 60) return { error: 'The manifest has no name.' };
  if (typeof m.apiVersion !== 'number' || !Number.isInteger(m.apiVersion) || m.apiVersion < 1) return { error: 'The manifest does not say which app version it is for (apiVersion).' };
  const list = m.widgets === undefined ? [] : m.widgets;
  if (!Array.isArray(list)) return { error: 'The manifest\'s widgets are not a list.' };
  const widgets: WidgetDecl[] = [];
  for (const w of list as Record<string, unknown>[]) {
    if (!w || typeof w.fence !== 'string' || !FENCE.test(w.fence)) return { error: 'A widget has no valid fence.' };
    if (widgets.some((x) => x.fence === w.fence)) return { error: `The fence "${w.fence}" is listed twice.` };
    if (typeof w.label !== 'string' || !w.label.trim() || w.label.length > 40) return { error: `The widget "${w.fence}" has no label.` };
    if (typeof w.icon !== 'string' || !PATH.test(w.icon)) return { error: `The widget "${w.fence}" has no valid icon.` };
    if (typeof w.starter !== 'string' || w.starter.length > 4000 || !w.starter.startsWith('```' + w.fence + '\n')) return { error: `The widget "${w.fence}" must start with \`\`\`${w.fence}.` };
    widgets.push({ fence: w.fence, label: w.label.trim(), icon: w.icon, starter: w.starter });
  }
  return { ok: { id: m.id, name: m.name.trim(), version: m.version, apiVersion: m.apiVersion, description: typeof m.description === 'string' ? m.description.slice(0, 300) : '', widgets } };
}
