import { describe, expect, it } from 'vitest';
import { splitAlt, withWidth, bytesToBase64, externalize, fromDiskBody, pictureName, pictureNames, inline, picturesInUse, toDiskBody } from './picturelink';

const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
const uri = `data:image/png;base64,${bytesToBase64(png)}`;

describe('image names', () => {
  it('come from the content and the type', async () => {
    const a = await pictureName(png, 'image/png');
    expect(a).toMatch(/^[0-9a-f]{16}\.png$/);
    expect(await pictureName(png, 'image/png')).toBe(a);
    expect(await pictureName(new Uint8Array([1]), 'image/png')).not.toBe(a);
    expect(await pictureName(png, 'image/jpeg')).toMatch(/\.jpg$/);
    await expect(pictureName(png, 'image/bmp')).rejects.toThrow();
  });
});

describe('links on disk', () => {
  const body = 'a ![pic](images/0123456789abcdef.png) b ![x](https://e.test/images/y.png) ![z](images/short.png)\n';
  it('are relative to the note and read back unchanged', () => {
    const disk = toDiskBody(body, 3);
    expect(disk).toContain('![pic](../../../.images/0123456789abcdef.png)');
    expect(disk).toContain('(https://e.test/images/y.png)');
    expect(disk).toContain('(images/short.png)'); // not one of ours
    expect(fromDiskBody(disk)).toBe(body);
    expect(fromDiskBody(toDiskBody(body, 1))).toBe(body);
    expect(fromDiskBody('![o](../images/0123456789abcdef.png)')).toBe('![o](images/0123456789abcdef.png)'); // the old visible folder
  });
  it('are found by name', () => { expect(pictureNames(body)).toEqual(['0123456789abcdef.png']); });
});

describe('moving pictures out of and back into the text', () => {
  it('replaces data addresses with links, storing each picture once', async () => {
    const saved: Uint8Array[] = [];
    const out = await externalize(`x ![a](${uri}) y ![b](${uri})`, async (mime, bytes) => { saved.push(bytes); expect(mime).toBe('image/png'); return 'aaaaaaaaaaaaaaaa.png'; });
    expect(out).toBe('x ![a](images/aaaaaaaaaaaaaaaa.png) y ![b](images/aaaaaaaaaaaaaaaa.png)');
    expect(saved).toHaveLength(1);
    expect([...saved[0]]).toEqual([...png]);
  });
  it('leaves a picture that could not be stored', async () => {
    expect(await externalize(`![a](${uri})`, async () => { throw new Error('no'); })).toBe(`![a](${uri})`);
    expect(await externalize('plain', async () => 'x')).toBe('plain');
  });
  it('puts them back for a backup', async () => {
    const out = await inline('![a](images/aaaaaaaaaaaaaaaa.png) ![b](images/bbbbbbbbbbbbbbbb.png)', async (n) => (n.startsWith('a') ? png : null));
    expect(out).toBe(`![a](${uri}) ![b](images/bbbbbbbbbbbbbbbb.png)`);
  });
});

describe('picture size', () => {
  it('reads a width off the end of the alt text', () => {
    expect(splitAlt('Page 2: Mitosis|420')).toEqual({ text: 'Page 2: Mitosis', width: 420 });
    expect(splitAlt('a | 300')).toEqual({ text: 'a', width: 300 });
    expect(splitAlt('plain')).toEqual({ text: 'plain', width: null });
    expect(splitAlt('')).toEqual({ text: '', width: null });
    expect(splitAlt('|250')).toEqual({ text: '', width: 250 });
  });
  it('does not take other bars or tiny numbers as a size', () => { expect(splitAlt('a|b')).toEqual({ text: 'a|b', width: null }); expect(splitAlt('a|5')).toEqual({ text: 'a|5', width: null }); });
  it('sets and clears it', () => {
    expect(withWidth('cap', 321.6)).toBe('cap|322');
    expect(withWidth('cap|100', 200)).toBe('cap|200');
    expect(withWidth('cap|100', null)).toBe('cap');
    expect(withWidth('', 200)).toBe('|200');
  });
});

describe('pictures in use', () => {
  const dirs: Record<string, string> = { m: 'Math', p: 'Physics' };
  const dirOf = (id: string) => dirs[id];

  it('lists, per folder, the pictures its notes link to', () => {
    const notes = [
      { subjectId: 'm', body: '![a](images/0123456789abcdef.png) and ![b](images/fedcba9876543210.jpg)' },
      { subjectId: 'm', body: '![a](images/0123456789abcdef.png)' },
      { subjectId: 'p', body: 'none' }
    ];
    expect(picturesInUse(notes, dirOf)).toEqual({ Math: ['0123456789abcdef.png', 'fedcba9876543210.jpg'], Physics: [] });
  });

  it('skips notes without a subject and subjects without a folder yet', () => {
    const notes = [{ subjectId: null, body: '![a](images/0123456789abcdef.png)' }, { subjectId: 'x', body: '![a](images/0123456789abcdef.png)' }];
    expect(picturesInUse(notes, dirOf)).toEqual({});
  });
});
