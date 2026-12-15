// Prints a version's entry from CHANGELOG.md (the lines under its `## X.Y.Z` heading), which is what the release says and what
// the app shows as "What's new":  node scripts/release-notes.mjs 0.2.1   (exit 1 when there is no entry)
import { readFileSync } from 'node:fs';

export function entryFor(changelog, version) {
  const lines = changelog.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^##\\s+v?${version.replace(/\./g, '\\.')}(?=\\s|$)`).test(l));
  if (start < 0) return '';
  const end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim();
}

if (process.argv[1]?.endsWith('release-notes.mjs')) {
  const version = process.argv[2] ?? '';
  const text = entryFor(readFileSync('CHANGELOG.md', 'utf8'), version);
  if (!text) { console.error(`CHANGELOG.md has no entry for ${version}.`); process.exit(1); }
  console.log(text);
}
