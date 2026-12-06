/** A request to show one task or note, made by search and picked up by the page that lists it. */
class Nav {
  reveal = $state<{ kind: 'task' | 'note'; id: string } | null>(null);
}
export const nav = new Nav();
