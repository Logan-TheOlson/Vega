// Packages, signs and publishes the modules:
//   node scripts/publish-modules.mjs pack <outDir>              packages and signs every built module, and the list (run  npm run modules  first)
//   node scripts/publish-modules.mjs publish [<tag>]            pack, put the packages on the `modules` release, and put the list in latest.json
//                                                               of release <tag> (default: the latest published one)
// The signing key is the modules key, never the app's: VEGA_MODULES_KEY (its text) and VEGA_MODULES_KEY_PASSWORD.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { indexEntry, listPayload, mergeLatest, packageName, zipFiles } from './modulepack.mjs';

const REPO = 'Logan-TheOlson/Vega';
const BASE = `https://github.com/${REPO}/releases/download/modules`;
const modulesDir = resolve('modules');

/** Signs a file with the modules key and returns the signature text. */
function sign(file) {
  const key = process.env.VEGA_MODULES_KEY;
  if (!key) throw new Error('VEGA_MODULES_KEY (the modules signing key) is not set.');
  execFileSync('npx', ['tauri', 'signer', 'sign', file], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY: key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.VEGA_MODULES_KEY_PASSWORD ?? '' }
  });
  return readFileSync(`${file}.sig`, 'utf8').trim();
}

const filesIn = (dir, prefix = '') =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesIn(join(dir, d.name), `${prefix}${d.name}/`) : [{ name: `${prefix}${d.name}`, data: readFileSync(join(dir, d.name)) }]));

export function pack(out) {
  mkdirSync(out, { recursive: true });
  const entries = [], made = [];
  for (const id of readdirSync(modulesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const dist = join(modulesDir, id, 'dist');
    if (!existsSync(join(dist, 'manifest.json'))) continue;
    if (!existsSync(join(dist, 'main.js'))) throw new Error(`${id} has not been built (run npm run modules).`);
    const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
    const bytes = zipFiles(filesIn(dist));
    const file = join(out, packageName(manifest));
    writeFileSync(file, bytes);
    entries.push(indexEntry(manifest, bytes, createHash('sha256').update(bytes).digest('hex'), sign(file), BASE));
    made.push(file);
    console.log(`packed ${manifest.id} ${manifest.version} (${bytes.length} bytes)`);
  }
  if (!entries.length) throw new Error('There are no built modules to publish.');
  const payload = listPayload(entries);
  const listFile = join(out, 'modules-list.json');
  writeFileSync(listFile, payload);
  const list = { payload, signature: sign(listFile) };
  writeFileSync(join(out, 'modules.json'), JSON.stringify(list));
  return { list, made };
}

const gh = (...args) => execFileSync('gh', args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });

function publish(tag) {
  const work = mkdtempSync(join(tmpdir(), 'vega-modules-'));
  try {
    const { list, made } = pack(work);
    try { gh('release', 'view', 'modules', '--repo', REPO); }
    catch { gh('release', 'create', 'modules', '--repo', REPO, '--title', 'Modules', '--notes', 'Module packages. Vega reads them through the module list in latest.json; nothing here needs to be downloaded by hand.', '--latest=false'); }
    gh('release', 'upload', 'modules', ...made, '--repo', REPO, '--clobber');
    const target = tag ?? JSON.parse(gh('release', 'list', '--repo', REPO, '--exclude-drafts', '--exclude-pre-releases', '--limit', '1', '--json', 'tagName')).at(0)?.tagName;
    if (!target) throw new Error('There is no release to put the module list in.');
    const latestFile = join(work, 'latest.json');
    gh('release', 'download', target, '--repo', REPO, '--pattern', 'latest.json', '--dir', work, '--clobber');
    writeFileSync(latestFile, JSON.stringify(mergeLatest(JSON.parse(readFileSync(latestFile, 'utf8')), list), null, 2));
    gh('release', 'upload', target, latestFile, '--repo', REPO, '--clobber');
    console.log(`the module list is in ${target}/latest.json`);
  } finally { rmSync(work, { recursive: true, force: true }); }
}

const [cmd, arg] = process.argv.slice(2);
if (import.meta.url === `file://${process.argv[1]}`) {
  if (cmd === 'pack' && arg) pack(resolve(arg));
  else if (cmd === 'publish') publish(arg);
  else { console.error('Usage: publish-modules.mjs pack <outDir> | publish [<tag>]'); process.exit(2); }
}
