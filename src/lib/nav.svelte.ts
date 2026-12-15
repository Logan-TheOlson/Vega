/** Requests to show something, made in one place and picked up by the page that has it. */
class Nav {
  /** Show one task, note or date (made by search). */
  reveal = $state<{ kind: 'task' | 'note' | 'event'; id: string } | null>(null);
  /** Show the Modules page in Settings: a counter (so asking again works) and the module to show, if any. */
  modulesRequest = $state(0);
  modulesFocus = $state<string | null>(null);
  openModules(id: string | null = null) { this.modulesFocus = id; this.modulesRequest++; }
}
export const nav = new Nav();
