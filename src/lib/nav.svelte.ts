/** A request to show one task or note, made by search and picked up by the page that lists it. */
class Nav {
  reveal = $state<{ kind: 'task' | 'note'; id: string } | null>(null);
  /** Opens the search box with this text in it (for example `#exam`, from a tag). */
  search = $state<string | null>(null);
  openSearch(query: string) { this.search = query; }
}
export const nav = new Nav();
