import { inflateRawSync, crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
// @ts-expect-error (plain script, no types)
import { findRelease, indexEntry, listPayload, mergeLatest, packageName, zipFiles } from './modulepack.mjs';

/** A small zip reader, as strict as the app's: finds the end, walks the directory, and checks sizes and checksums. */
function unzip(buf: Buffer): Record<string, string> {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const [crc, csize, size, nlen, off] = [buf.readUInt32LE(p + 16), buf.readUInt32LE(p + 20), buf.readUInt32LE(p + 24), buf.readUInt16LE(p + 28), buf.readUInt32LE(p + 42)];
    const name = buf.subarray(p + 46, p + 46 + nlen).toString();
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = inflateRawSync(buf.subarray(start, start + csize));
    expect(data.length).toBe(size);
    expect(crc32(data)).toBe(crc);
    out[name] = data.toString();
    p += 46 + nlen;
  }
  return out;
}

const files = [{ name: 'main.js', data: 'export function activate(){}' }, { name: 'manifest.json', data: '{"id":"demo"}' }, { name: 'sub/docs.md', data: '# docs\n'.repeat(50) }];

describe('packaging', () => {
  it('makes a zip that reads back exactly', () => {
    expect(unzip(zipFiles(files))).toEqual({ 'main.js': files[0].data, 'manifest.json': files[1].data, 'sub/docs.md': files[2].data });
  });
  it('is the same bytes every time, whatever order the files come in', () => {
    expect(zipFiles(files).equals(zipFiles([...files].reverse()))).toBe(true);
  });
  it('handles an empty file', () => {
    expect(unzip(zipFiles([{ name: 'empty.css', data: '' }]))).toEqual({ 'empty.css': '' });
  });
});

describe('the module list', () => {
  const manifest = { id: 'demo', name: 'Demo', version: '1.2.0', apiVersion: 1, description: 'd', widgets: [{ fence: 'demo', icon: 'M1 1' }, { fence: 'demo2', icon: 'M2 2' }] };
  it('names the package and describes it for the app', () => {
    expect(packageName(manifest)).toBe('demo-1.2.0.vegamodule');
    expect(indexEntry(manifest, Buffer.from('abc'), 'h', 's', 'https://github.com/x/releases/download/modules')).toEqual({
      id: 'demo', name: 'Demo', description: 'd', version: '1.2.0', apiVersion: 1, fences: ['demo', 'demo2'], icon: 'M1 1',
      url: 'https://github.com/x/releases/download/modules/demo-1.2.0.vegamodule', sha256: 'h', size: 3, signature: 's'
    });
  });
  it('takes the icon of a module with no widgets from its manifest', () => {
    const e = indexEntry({ ...manifest, widgets: undefined, icon: 'M3 3' }, Buffer.from('abc'), 'h', 's', 'https://x');
    expect(e.icon).toBe('M3 3');
  });
  it('carries a counter that goes up with time', () => {
    const a = JSON.parse(listPayload([], 1_800_000_000_000)), b = JSON.parse(listPayload([], 1_800_000_001_000));
    expect(b.counter).toBeGreaterThan(a.counter);
    expect(a.modules).toEqual([]);
  });
  it('goes into latest.json without touching the rest, replacing an older list', () => {
    const latest = { version: '1.0.0', platforms: { 'linux-x86_64': { url: 'u', signature: 's' } }, modules: { payload: 'old', signature: 'old' } };
    const merged = mergeLatest(latest, { payload: 'p', signature: 'g' });
    expect(merged).toEqual({ ...latest, modules: { payload: 'p', signature: 'g' } });
    expect(latest.modules.payload).toBe('old');
  });
});

describe('finding the release for the module list', () => {
  const releases = [{ tag_name: 'v0.3.0', draft: true, prerelease: false }, { tag_name: 'v0.2.0', draft: false, prerelease: false }, { tag_name: 'v0.2.0-rc', draft: false, prerelease: true }];
  it('finds a draft by its tag', () => expect(findRelease(releases, 'v0.3.0')?.draft).toBe(true));
  it('with no tag takes the newest published one, not a draft or a pre-release', () => expect(findRelease(releases, undefined)?.tag_name).toBe('v0.2.0'));
  it('says when there is none', () => { expect(findRelease(releases, 'v9')).toBeNull(); expect(findRelease([releases[0]], undefined)).toBeNull(); });
});
