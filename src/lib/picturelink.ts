/**
 * Pictures in notes. A note holds `![alt](images/<name>)`; the picture itself is a file in the subject's
 * hidden `.images` folder, named after its content (so pasting the same picture twice stores it once). On disk the
 * link is written relative to the note's own folder so any Markdown tool can show it (see `toDiskBody`).
 * Older notes carried the picture inside the text as a data address; `externalize` moves those out.
 */

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** The link a note keeps for a picture. */
export const PICTURE_SRC = /^images\/([0-9a-f]{16}\.(?:png|jpg|gif|webp))$/;

export const mimeOf = (name: string) => MIME[name.slice(name.lastIndexOf('.') + 1)] ?? 'application/octet-stream';

/** The name a picture is stored under. */
export async function pictureName(bytes: Uint8Array, mime: string): Promise<string> {
  const ext = EXT[mime];
  if (!ext) throw new Error('That kind of picture is not supported (use PNG, JPEG, GIF or WebP).');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return `${[...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')}.${ext}`;
}

const DATA_IMAGE = /(!\[[^\]]*\]\()(data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+)(\))/g;
const REF = /(!\[[^\]]*\]\()images\/([0-9a-f]{16}\.(?:png|jpg|gif|webp))(\))/g;
const DISK_REF = /(!\[[^\]]*\]\()(?:\.\.\/)+\.?images\/([0-9a-f]{16}\.(?:png|jpg|gif|webp))(\))/g;

export function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const base64ToBytes = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** The links of a note as they are written to its file: relative to the note's folder, `depth` levels below the subject's. */
export function toDiskBody(body: string, depth: number): string {
  if (!body.includes('](images/')) return body;
  return body.replace(REF, (_m, a, name, z) => `${a}${'../'.repeat(depth)}.images/${name}${z}`);
}
/** The reverse: whatever number of `../` a file used (and whether the folder is `.images` or the old `images`), the note keeps the plain `images/<name>`. */
export function fromDiskBody(body: string): string {
  if (!body.includes('images/')) return body;
  return body.replace(DISK_REF, (_m, a, name, z) => `${a}images/${name}${z}`);
}

/** Every stored picture a body links to. */
export function pictureNames(body: string): string[] {
  return [...new Set([...body.matchAll(REF)].map((m) => m[2]))];
}

/** For each subject folder, the pictures its notes link to: what must be kept when the rest is put in the trash. Subjects without a folder on disk yet are left out. */
export function picturesInUse(notes: { subjectId: string | null; body: string }[], dirOf: (subjectId: string) => string | undefined): Record<string, string[]> {
  const keep: Record<string, string[]> = {};
  for (const n of notes) {
    const dir = n.subjectId ? dirOf(n.subjectId) : undefined;
    if (!dir) continue;
    const used = (keep[dir] ??= []);
    for (const name of pictureNames(n.body)) if (!used.includes(name)) used.push(name);
  }
  return keep;
}

/**
 * Moves the pictures that sit inside a note's text (as data addresses) into files: `save` stores one and returns its
 * name. A picture that cannot be stored is left where it is.
 */
export async function externalize(body: string, save: (mime: string, bytes: Uint8Array) => Promise<string | null>): Promise<string> {
  if (!body.includes('data:image/')) return body;
  const found = [...body.matchAll(DATA_IMAGE)];
  if (!found.length) return body;
  const names = new Map<string, string | null>();
  for (const m of found) {
    if (names.has(m[2])) continue;
    try { names.set(m[2], await save(`image/${m[3]}`, base64ToBytes(m[2].slice(m[2].indexOf(',') + 1)))); } catch { names.set(m[2], null); }
  }
  return body.replace(DATA_IMAGE, (whole, a, uri, _t, z) => { const n = names.get(uri); return n ? `${a}images/${n}${z}` : whole; });
}

/** The opposite, for backups: puts the pictures back into the text, so a backup is one self-contained file. */
export async function inline(body: string, read: (name: string) => Promise<Uint8Array | null>): Promise<string> {
  const names = pictureNames(body);
  if (!names.length) return body;
  const uris = new Map<string, string>();
  for (const n of names) {
    const bytes = await read(n).catch(() => null);
    if (bytes) uris.set(n, `data:${mimeOf(n)};base64,${bytesToBase64(bytes)}`);
  }
  return body.replace(REF, (whole, a, name, z) => (uris.has(name) ? `${a}${uris.get(name)}${z}` : whole));
}

// ---- Picture size ----

const SIZED = /^([\s\S]*?)\s*\|\s*(\d{2,4})$/;
/** A picture's alt text may end in `|width` (pixels), the way other note apps write a size: `![caption|320](images/…)`. */
export function splitAlt(alt: string): { text: string; width: number | null } {
  const m = SIZED.exec(alt);
  return m ? { text: m[1], width: Number(m[2]) } : { text: alt, width: null };
}
/** The alt text with its width set (or taken off when null). */
export function withWidth(alt: string, width: number | null): string {
  const { text } = splitAlt(alt);
  return width === null ? text : `${text}|${Math.round(width)}`;
}
