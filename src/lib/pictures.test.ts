import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pictures, type PictureDisk } from './pictures';
import { bytesToBase64 } from './picturelink';

const png = new Uint8Array([137, 80, 78, 71, 9, 8, 7]);
const uri = `data:image/png;base64,${bytesToBase64(png)}`;

/** An in-memory disk, and a record of what was asked of it. */
function memoryDisk() {
  const files = new Map<string, Uint8Array>();
  const pruned: Record<string, string[]>[] = [];
  const reads: string[] = [];
  const disk: PictureDisk = {
    save: async (dir, name, bytes) => { files.set(`${dir}/${name}`, bytes); },
    read: async (dir, name) => { reads.push(`${dir}/${name}`); return files.get(`${dir}/${name}`) ?? null; },
    prune: async (keep) => { pruned.push(keep); }
  };
  return { disk, files, pruned, reads };
}

const dirs: Record<string, string> = { s: 'Math', t: 'Physics' };
let mem: ReturnType<typeof memoryDisk>;
let writable: boolean;
let serialCalls: number;
let pictures: Pictures;

beforeEach(() => {
  mem = memoryDisk();
  writable = true;
  serialCalls = 0;
  pictures = new Pictures({
    disk: mem.disk,
    serial: (fn) => { serialCalls++; return fn(); },
    dirOf: (id) => dirs[id],
    writable: () => writable
  });
});

describe('adding a picture', () => {
  it('stores it in the subject\'s folder under a name from its content, and returns the link', async () => {
    const src = await pictures.add('s', png, 'image/png');
    expect(src).toMatch(/^images\/[0-9a-f]{16}\.png$/);
    expect([...mem.files.keys()]).toEqual([`Math/${src.slice('images/'.length)}`]);
    expect(await pictures.add('s', png, 'image/png')).toBe(src);
    expect(mem.files.size).toBe(1);
  });

  it('is refused while changes are turned off, and stores nothing', async () => {
    writable = false;
    await expect(pictures.add('s', png, 'image/png')).rejects.toThrow(/changes are turned off/);
    expect(mem.files.size).toBe(0);
  });

  it('refuses a kind of image it does not keep', async () => {
    await expect(pictures.add('s', png, 'image/bmp')).rejects.toThrow(/not supported/);
  });

  it('goes through the serial queue, like every other disk call', async () => {
    await pictures.add('s', png, 'image/png');
    expect(serialCalls).toBe(1);
  });
});

describe('showing a picture', () => {
  afterEach(() => vi.restoreAllMocks());

  it('gives an address for a stored picture, reading the file once', async () => {
    const src = await pictures.add('s', png, 'image/png');
    expect(await pictures.url('s', src)).toMatch(/^blob:/);
    expect(await pictures.url('s', src)).toMatch(/^blob:/);
    expect(mem.reads).toHaveLength(1);
  });

  it('gives null for a missing picture and for a link that is not one of ours', async () => {
    expect(await pictures.url('s', 'images/0000000000000000.png')).toBeNull();
    expect(await pictures.url('s', 'https://x.test/a.png')).toBeNull();
  });

  it('gives back the addresses it handed out when cleared', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const src = await pictures.add('s', png, 'image/png');
    const url = await pictures.url('s', src);
    pictures.clear();
    expect(revoke).toHaveBeenCalledWith(url);
    revoke.mockRestore();
  });

  it('reads again after clear()', async () => {
    const src = await pictures.add('s', png, 'image/png');
    await pictures.url('s', src);
    pictures.clear();
    await pictures.url('s', src);
    expect(mem.reads).toHaveLength(2);
  });
});

describe('forSubject', () => {
  const file = () => new File([png as BlobPart], 'a.png', { type: 'image/png' });

  it('saves and shows pictures for that subject', async () => {
    const images = pictures.forSubject('s');
    const src = await images.save(file());
    expect(src).toMatch(/^images\/[0-9a-f]{16}\.png$/);
    expect(await images.url(src)).toMatch(/^blob:/);
  });

  it('for a note with no subject, says so and shows nothing', async () => {
    const images = pictures.forSubject(null);
    await expect(images.save(file())).rejects.toThrow('Put this note in a subject to add pictures.');
    expect(await images.url('images/0123456789abcdef.png')).toBeNull();
  });

  it('refuses a file that is not a supported image', async () => {
    await expect(pictures.forSubject('s').save(new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toThrow(/not supported/);
  });
});

describe('moving pictures out of note text', () => {
  const note = (id: string, subjectId: string | null, body: string) => ({ id, title: '', body, updated: 1, subjectId, folderId: null });

  it('stores each embedded picture and swaps in its link, saying whether anything changed', async () => {
    const notes = [note('a', 's', `hi ![p](${uri})`), note('b', 't', 'plain')];
    expect(await pictures.externalize(notes, (id) => dirs[id])).toBe(true);
    expect(notes[0].body).toMatch(/^hi !\[p\]\(images\/[0-9a-f]{16}\.png\)$/);
    expect(notes[1].body).toBe('plain');
    expect([...mem.files.keys()][0]).toMatch(/^Math\//);
    expect(await pictures.externalize(notes, (id) => dirs[id])).toBe(false);
  });

  it('leaves notes with no subject or no folder as they are', async () => {
    const notes = [note('a', null, `![p](${uri})`), note('b', 'zzz', `![p](${uri})`)];
    expect(await pictures.externalize(notes, (id) => dirs[id])).toBe(false);
    expect(notes[0].body).toContain('data:image');
    expect(mem.files.size).toBe(0);
  });

  it('works even while changes are turned off (it is a repair of old notes)', async () => {
    writable = false;
    const notes = [note('a', 's', `![p](${uri})`)];
    expect(await pictures.externalize(notes, (id) => dirs[id])).toBe(true);
  });
});

describe('putting pictures back into note text (for a backup)', () => {
  it('inlines stored pictures and leaves other notes as they are', async () => {
    const src = await pictures.add('s', png, 'image/png');
    const notes = [
      { id: 'a', title: '', body: `![p](${src})`, updated: 1, subjectId: 's', folderId: null },
      { id: 'b', title: '', body: 'plain', updated: 1, subjectId: 's', folderId: null }
    ];
    const out = await pictures.inlineNotes(notes);
    expect(out[0].body).toBe(`![p](${uri})`);
    expect(out[1]).toBe(notes[1]);
    expect(notes[0].body).toBe(`![p](${src})`);
  });
});

describe('pruning', () => {
  it('hands what is still used to the disk, through the serial queue', async () => {
    const keep = { Math: ['0123456789abcdef.png'] };
    await pictures.prune(keep);
    expect(mem.pruned).toEqual([keep]);
    expect(serialCalls).toBe(1);
  });
});
