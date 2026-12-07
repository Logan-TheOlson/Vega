/** A request to show one task, note or date, made by search and picked up by the page that lists it. */
class Nav {
  reveal = $state<{ kind: 'task' | 'note' | 'event'; id: string } | null>(null);
}
export const nav = new Nav();
