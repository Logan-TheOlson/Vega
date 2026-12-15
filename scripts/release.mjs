// Sets the app's version everywhere it is written, commits that and tags it:  npm run release -- 0.2.0
// Then  git push --follow-tags  starts the Release workflow, which builds the installers into a draft GitHub release.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { entryFor } from './release-notes.mjs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) { console.error('Usage: npm run release -- X.Y.Z (three numbers, like 0.2.0)'); process.exit(1); }
if (!entryFor(readFileSync('CHANGELOG.md', 'utf8'), version)) { console.error(`Write what is new in CHANGELOG.md first: add a "## ${version}" heading with a line for each change.`); process.exit(1); }
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
if (git('status', '--porcelain')) { console.error('Commit or stash your changes first.'); process.exit(1); }
if (git('tag', '--list', `v${version}`)) { console.error(`v${version} already exists.`); process.exit(1); }

const edit = (file, change) => { const old = readFileSync(file, 'utf8'), next = change(old); if (next === old) { console.error(`${file}: version not found`); process.exit(1); } writeFileSync(file, next); };
const json = (file) => edit(file, (t) => t.replace(/("version":\s*")[^"]+/, `$1${version}`)); // (the first "version" is the app's)
json('package.json');
json('src-tauri/tauri.conf.json');
edit('package-lock.json', (t) => t.replace(/("version":\s*")[^"]+/, `$1${version}`).replace(/("packages":\s*\{\s*"":\s*\{[^}]*?"version":\s*")[^"]+/, `$1${version}`));
edit('src-tauri/Cargo.toml', (t) => t.replace(/^version = ".*"$/m, `version = "${version}"`));
edit('src-tauri/Cargo.lock', (t) => t.replace(/(name = "vega"\nversion = ")[^"]+/, `$1${version}`));

git('add', '-A');
git('commit', '-m', `Release v${version}`);
git('tag', '-a', `v${version}`, '-m', `Vega ${version}`); // (annotated, so --follow-tags pushes it)
console.log(`Committed and tagged v${version}. Push it to build the installers:\n  git push --follow-tags`);
