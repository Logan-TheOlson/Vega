// The parts of publishing modules that are plain functions (packaging, the signed list, merging it into latest.json),
// kept apart from publish-modules.mjs, which does the signing and talks to GitHub, so they can be tested.
import { crc32, deflateRawSync } from 'node:zlib';

/** A zip file holding `files` ([{ name, data }]). The same files always give the same bytes (a fixed date, a fixed order). */
export function zipFiles(files) {
  const parts = [], central = [];
  let offset = 0;
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // 1 January 2026
  for (const { name, data } of [...files].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const raw = Buffer.from(data), packed = deflateRawSync(raw, { level: 9 }), nm = Buffer.from(name);
    const crc = crc32(raw);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt16LE(0, 10); head.writeUInt16LE(DOS_DATE, 12); head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(nm.length, 26);
    parts.push(head, nm, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0, 12); c.writeUInt16LE(DOS_DATE, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed.length, 20);
    c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nm);
    offset += head.length + nm.length + packed.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

/** The file name of a module's package. */
export const packageName = (manifest) => `${manifest.id}-${manifest.version}.vegamodule`;

/** One entry of the module list, from a module's manifest and its packaged, signed file. */
export function indexEntry(manifest, bytes, sha256, signature, base) {
  const widgets = manifest.widgets ?? [];
  return {
    id: manifest.id,
    name: manifest.name,
    description: manifest.description ?? '',
    version: manifest.version,
    apiVersion: manifest.apiVersion,
    fences: widgets.map((w) => w.fence),
    icon: manifest.icon ?? widgets[0]?.icon ?? '',
    url: `${base}/${packageName(manifest)}`,
    sha256,
    size: bytes.length,
    signature
  };
}

/** The text that gets signed: the list and a counter that only goes up (the time, in seconds, so nothing has to be remembered). */
export const listPayload = (modules, now = Date.now()) => JSON.stringify({ counter: Math.floor(now / 1000), modules });

/** The release to put the module list in, from GitHub's list of releases (drafts included, newest first): the one tagged `tag`, or with no tag the newest that is published. */
export function findRelease(releases, tag) {
  return releases.find((r) => (tag ? r.tag_name === tag : !r.draft && !r.prerelease)) ?? null;
}

/** `latest.json` with the signed list in its `modules` section (everything else is left as it is). */
export function mergeLatest(latest, signedList) {
  return { ...latest, modules: { payload: signedList.payload, signature: signedList.signature } };
}
