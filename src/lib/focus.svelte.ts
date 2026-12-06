/**
 * Focus mode: the sidebar, the file list and the other panels fold away so the open note gets the room. It only
 * overrides how things are shown; it changes none of the saved choices, so leaving it brings everything back as it was.
 */
class Focus {
  active = $state(false);
  toggle() { this.active = !this.active; }
  off() { this.active = false; }
}

export const focus = new Focus();
