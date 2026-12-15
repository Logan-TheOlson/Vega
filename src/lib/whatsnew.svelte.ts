import changelog from '../../CHANGELOG.md?raw';
import { entriesBetween, parseChangelog, type Entry } from './whatsnew';

export const ENTRIES: Entry[] = parseChangelog(changelog);
const SEEN_KEY = 'vega.seenVersion';

/** The "What's new" dialog: what it shows right now (null while it is closed), and when Vega opens it by itself. */
class WhatsNew {
  shown = $state<{ title: string; entries: Entry[] } | null>(null);
  show(title: string, entries: Entry[]) { this.shown = { title, entries }; }
  close() { this.shown = null; }
  /** The latest versions written in the changelog, for a button that asks to see them. */
  recent(title = "What's new") { this.show(title, ENTRIES.slice(0, 3)); }
  /** After Vega was updated: shows what changed since the version this device last ran. The first run only remembers the version. */
  afterUpdate(current: string) {
    let seen: string | null = null;
    try { seen = localStorage.getItem(SEEN_KEY); localStorage.setItem(SEEN_KEY, current); } catch { return; }
    if (!seen || seen === current) return;
    const entries = entriesBetween(ENTRIES, seen, current);
    if (entries.length) this.show(`Vega is now ${current}`, entries);
  }
}
export const whatsNew = new WhatsNew();
