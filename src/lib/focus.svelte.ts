/**
 * Focus mode: the sidebar, the file list and the other panels fold away so the open note gets the room. It only
 * overrides how things are shown; it changes none of the saved choices, so leaving it brings everything back as it was.
 */
class Focus {
  active = $state(false);
  /** A panel was opened from focus mode: focus ends, but the sidebar stays as icons until it is opened itself. */
  rail = $state(false);
  toggle() { this.active = !this.active; this.rail = false; }
  off() { this.active = false; }
  openPanel() { this.active = false; this.rail = true; }
}

export const focus = new Focus();
