// Builds every module in modules/<id>/ (the ones with a manifest.json) into modules/<id>/dist, ready to be packaged,
// and copies the default modules into src-tauri/default-modules/, which the app carries inside it:  npm run modules
import { build } from 'vite';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Modules the app installs by itself on first launch. A dev build (`dev:sandbox`, `release:dev`) carries every module, so a module's own changes show up without publishing it. */
const DEFAULT = ['sketch'];
const ALL = process.env.VEGA_ALL_MODULES === '1' || process.env.VEGA_DEV === '1';
const root = resolve('modules');
const bundled = resolve('src-tauri/default-modules');

/** The editor's own libraries are not bundled into a module: it reaches them through the host (see `host.ts`). */
const FROM_HOST = { '@codemirror/state': 'state', '@codemirror/view': 'view', '@codemirror/commands': 'commands' };
const hostEditor = {
  name: 'vega-host-editor',
  enforce: 'pre',
  resolveId: (id) => (id in FROM_HOST ? `\0host:${id}` : null),
  async load(id) {
    if (!id.startsWith('\0host:')) return null;
    const pkg = id.slice(6);
    const names = Object.keys(await import(pkg)).filter((k) => k !== 'default' && /^[A-Za-z_$][\w$]*$/.test(k));
    return `const m = globalThis.__vegaCm.${FROM_HOST[pkg]};\n${names.map((k) => `export const ${k} = m.${k};`).join('\n')}\n`;
  }
};

rmSync(bundled, { recursive: true, force: true });
mkdirSync(bundled, { recursive: true });
for (const id of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  const dir = join(root, id);
  if (!existsSync(join(dir, 'manifest.json'))) continue;
  const out = join(dir, 'dist');
  await build({
    configFile: false,
    logLevel: 'warn',
    plugins: [hostEditor],
    build: { outDir: out, emptyOutDir: true, minify: true, lib: { entry: join(dir, 'src/main.ts'), formats: ['es'], fileName: () => 'main.js' } }
  });
  // the stylesheet is whatever the code's own imports brought (such as a library's) and then the module's own style.css
  const brought = readdirSync(out).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(out, f), 'utf8'));
  for (const f of readdirSync(out).filter((f) => f.endsWith('.css'))) rmSync(join(out, f));
  const own = existsSync(join(dir, 'style.css')) ? [readFileSync(join(dir, 'style.css'), 'utf8')] : [];
  if (brought.length + own.length) writeFileSync(join(out, 'style.css'), [...brought, ...own].join('\n'));
  for (const f of ['manifest.json', 'docs.md']) if (existsSync(join(dir, f))) cpSync(join(dir, f), join(out, f));
  const version = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).version;
  console.log(`built ${id} ${version}`);
  if (ALL || DEFAULT.includes(id)) cpSync(out, join(bundled, id), { recursive: true });
}
