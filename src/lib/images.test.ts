import { describe, expect, it } from 'vitest';
import { bytesToBase64, externalize, fromDiskBody, imageName, imageNames, inline, toDiskBody } from './images';

const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
const uri = `data:image/png;base64,${bytesToBase64(png)}`;

describe('image names', () => {
  it('come from the content and the type', async () => {
    const a = await imageName(png, 'image/png');
    expect(a).toMatch(/^[0-9a-f]{16}\.png$/);
    expect(await imageName(png, 'image/png')).toBe(a);
    expect(await imageName(new Uint8Array([1]), 'image/png')).not.toBe(a);
    expect(await imageName(png, 'image/jpeg')).toMatch(/\.jpg$/);
    await expect(imageName(png, 'image/bmp')).rejects.toThrow();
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
  it('are found by name', () => { expect(imageNames(body)).toEqual(['0123456789abcdef.png']); });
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
