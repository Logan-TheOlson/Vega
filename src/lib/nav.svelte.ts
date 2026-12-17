import { MISC_ID, store } from './store.svelte';
import { layoutStore } from './layout.svelte';
import type { PanelId } from './layout';

/** What a request to "show this" can point at. */
export type RevealKind = 'task' | 'note' | 'date';
const PANEL: Record<RevealKind, PanelId> = { task: 'tasks', note: 'notes', date: 'dates' };

/** Requests to show something, made in one place and picked up by the page that has it. */
class Nav {
  /** The Task, Note or Date waiting to be shown (made by search, Today or the day line). */
  reveal = $state<{ kind: RevealKind; id: string } | null>(null);

  /**
   * Asks to show one Task, Note or Date: brings its panel to the front and leaves a request for that panel to pick up
   * (see take). Returns the subject that holds it, for the page to open, or null when it no longer exists.
   */
  show(kind: RevealKind, id: string): string | null {
    const owner = (kind === 'task' ? store.tasks : kind === 'note' ? store.notes : store.events).find((x) => x.id === id);
    if (!owner) return null;
    const panel = PANEL[kind];
    if (layoutStore.isHidden(panel)) layoutStore.toggle(panel);
    const group = layoutStore.layout.columns.flatMap((c) => c.groups).find((g) => g.panels.includes(panel));
    if (group) layoutStore.activate(group.id, panel);
    this.reveal = { kind, id };
    return owner.subjectId ?? MISC_ID;
  }

  /** For a panel of this subject: the id of the waiting request if it is a `kind` held by this subject. Taking it clears the request. */
  take(kind: RevealKind, subjectId: string | null): string | null {
    const r = this.reveal;
    if (!r || r.kind !== kind || !subjectId) return null;
    const owner = (kind === 'task' ? store.tasks : kind === 'note' ? store.notes : store.events).find((x) => x.id === r.id);
    if ((owner?.subjectId ?? MISC_ID) !== subjectId) return null;
    this.reveal = null;
    return r.id;
  }

  /** Show the Modules page in Settings: a counter (so asking again works) and the module to show, if any. */
  modulesRequest = $state(0);
  modulesFocus = $state<string | null>(null);
  openModules(id: string | null = null) { this.modulesFocus = id; this.modulesRequest++; }
}
export const nav = new Nav();
