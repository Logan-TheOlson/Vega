/**
 * An index of the tags across the notes, kept up to date by comparing: a note is counted again only when its list
 * of tags is no longer the same as last time. Reading is lazy and nothing is stored on disk, so the notes stay the
 * only source of truth.
 */
import { tagKey } from './tags';

type Note = { id: string; tags: string[] };
type Entry = { key: string; tags: string[] };
export type TagCount = { tag: string; count: number };

export class TagIndex {
  #notes = new Map<string, Entry>();
  #counts = new Map<string, TagCount>();
  #sorted: TagCount[] | null = null;

  #add(tags: string[]) {
    for (const t of tags) {
      const c = this.#counts.get(tagKey(t));
      if (c) c.count++; else this.#counts.set(tagKey(t), { tag: t, count: 1 });
    }
    this.#sorted = null;
  }
  #drop(tags: string[]) {
    for (const t of tags) {
      const c = this.#counts.get(tagKey(t));
      if (c && --c.count <= 0) this.#counts.delete(tagKey(t));
    }
    this.#sorted = null;
  }

  /** The tags of a note; the index is brought up to date for it if its tags changed since the last look. */
  tagsOf(note: Note): string[] {
    const key = note.tags.join('\n');
    const e = this.#notes.get(note.id);
    if (e && e.key === key) return e.tags;
    if (e) this.#drop(e.tags);
    const tags = [...note.tags];
    this.#notes.set(note.id, { key, tags });
    this.#add(tags);
    return tags;
  }

  /** Every tag in `notes` with the number of notes using it, most used first. Notes that are gone are forgotten. */
  counts(notes: Note[]): TagCount[] {
    for (const n of notes) this.tagsOf(n);
    if (this.#notes.size > notes.length) {
      const live = new Set(notes.map((n) => n.id));
      for (const [id, e] of this.#notes) if (!live.has(id)) { this.#drop(e.tags); this.#notes.delete(id); }
    }
    return (this.#sorted ??= [...this.#counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)));
  }
}

/** The one index the app uses. */
export const tagIndex = new TagIndex();
