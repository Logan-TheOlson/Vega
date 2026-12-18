import { invoke } from '@tauri-apps/api/core';
import { preparePicture, type NotePictures } from './format/picture';
import { PICTURE_SRC, externalize, pictureName, inline, mimeOf } from './picturelink';
import type { Note } from './model';

/** Where pictures are kept: files in a subject's folder, named after their content. */
export type PictureDisk = {
  save(dir: string, name: string, bytes: Uint8Array): Promise<void>;
  /** The file's bytes, or null if there is none. */
  read(dir: string, name: string): Promise<Uint8Array | null>;
  /** Puts every picture not listed in `keep` (folder → names) in the trash (see `pictures.rs`). */
  prune(keep: Record<string, string[]>): Promise<void>;
};

/** The app's disk: the Rust commands. */
export const tauriDisk: PictureDisk = {
  save: async (dir, name, bytes) => {
    // Header values are plain text; the folder name may not be.
    await invoke('save_picture', bytes, { headers: { 'x-dir': encodeURIComponent(dir), 'x-name': name } });
  },
  read: async (dir, name) => {
    try { return new Uint8Array(await invoke<ArrayBuffer>('read_picture', { dir, name })); } catch { return null; }
  },
  prune: async (keep) => { await invoke('prune_pictures', { keep }); }
};

export type PicturesDeps = {
  /** Runs disk work one piece at a time, with the rest of the app's disk work. */
  serial: <T>(fn: () => Promise<T>) => Promise<T>;
  /** The folder a subject's pictures live in. */
  dirOf: (subjectId: string) => string;
  /** Whether adding is allowed (it is not while the data could not be read). */
  writable: () => boolean;
  disk?: PictureDisk;
};

/**
 * The pictures in notes: stores them, finds them again, and moves them between files and note text. A note keeps the
 * link `images/<name>`; this module is the only place that knows how a link becomes a file (see `picturelink.ts` for the link).
 * When to prune, and which folders exist on disk, are the caller's to decide.
 */
export class Pictures {
  #urls = new Map<string, string>();
  #disk: PictureDisk;
  constructor(private d: PicturesDeps) { this.#disk = d.disk ?? tauriDisk; }

  /** Stores a picture in a subject's folder and returns the link a note keeps for it. */
  async add(subjectId: string, bytes: Uint8Array, mime: string): Promise<string> {
    if (!this.d.writable()) throw new Error("Vega couldn't read your data file, so changes are turned off to protect it.");
    return `images/${await this.#store(this.d.dirOf(subjectId), bytes, mime)}`;
  }

  async #store(dir: string, bytes: Uint8Array, mime: string): Promise<string> {
    const name = await pictureName(bytes, mime);
    await this.d.serial(() => this.#disk.save(dir, name, bytes));
    return name;
  }

  /** An address the page can show for a note's picture link, or null if it is not one of ours or is missing. */
  async url(subjectId: string, src: string): Promise<string | null> {
    const name = PICTURE_SRC.exec(src)?.[1];
    if (!name) return null;
    const dir = this.d.dirOf(subjectId);
    const key = `${dir}/${name}`;
    const known = this.#urls.get(key);
    if (known) return known;
    const bytes = await this.#read(dir, name);
    if (!bytes) return null;
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeOf(name) }));
    this.#urls.set(key, url);
    return url;
  }

  #read(dir: string, name: string) { return this.d.serial(() => this.#disk.read(dir, name)); }

  /** What the editor needs for a note: shrinks and stores a picked or pasted file, and shows stored ones. A note with no subject has nowhere to keep them. */
  forSubject(subjectId: string | null): NotePictures {
    return {
      save: async (file) => {
        if (!subjectId) throw new Error('Put this note in a subject to add pictures.');
        const { bytes, mime } = await preparePicture(file);
        return this.add(subjectId, bytes, mime);
      },
      url: async (src) => (subjectId ? this.url(subjectId, src) : null)
    };
  }

  /** Moves pictures stored inside note text (older notes, imported backups) out into files. Returns whether any note changed. */
  async externalize(notes: Note[], dirOf: (subjectId: string) => string | undefined): Promise<boolean> {
    let changed = false;
    for (const n of notes) {
      const dir = n.subjectId ? dirOf(n.subjectId) : undefined;
      if (!dir || !n.body.includes('data:image/')) continue;
      const body = await externalize(n.body, (mime, bytes) => this.#store(dir, bytes, mime));
      if (body !== n.body) { n.body = body; changed = true; }
    }
    return changed;
  }

  /** The notes with their pictures put back into the text, for a backup that is one file. The notes given are not changed. */
  inlineNotes(notes: Note[]): Promise<Note[]> {
    return Promise.all(notes.map(async (n) => {
      const dir = n.subjectId ? this.d.dirOf(n.subjectId) : undefined;
      return dir && n.body.includes('](images/') ? { ...n, body: await inline(n.body, (name) => this.#read(dir, name)) } : n;
    }));
  }

  /** Puts every picture not in `keep` (folder → names) in the trash. */
  prune(keep: Record<string, string[]>): Promise<void> {
    return this.d.serial(() => this.#disk.prune(keep));
  }

  /** Gives back the addresses handed out, for when the workspace changes. */
  clear() {
    for (const url of this.#urls.values()) URL.revokeObjectURL(url);
    this.#urls.clear();
  }
}
