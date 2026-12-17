/** The iNiR widgets the module carries, and putting them into iNiR's widgets folder (or taking them out). */
import type { ModuleFiles } from '../../../src/lib/modules/files';

export type Files = Pick<ModuleFiles, 'write' | 'remove' | 'isDir' | 'path' | 'list'>;

/** Every file under widgets/, as text: 'vega-tasks/IrisFace.qml' → its contents. */
const sources = import.meta.glob('../widgets/**/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const bundled = Object.entries(sources).map(([path, text]) => [path.replace('../widgets/', ''), text] as const);
export const WIDGET_NAMES = [...new Set(bundled.map(([p]) => p.split('/')[0]))];

const DIR = 'inir/widgets';

/** The widgets with the folder this Vega writes to filled in (it differs between builds: the dev build has its own). */
export function widgetFiles(channelDir: string): (readonly [string, string])[] {
  const dir = channelDir.replace(/[\\"]/g, (c) => `\\${c}`);
  return bundled.map(([p, t]) => [p, t.replaceAll('@CHANNEL_DIR@', dir)] as const);
}

export async function installWidgets(f: Files) {
  const channel = (await f.path('own', '')).replace(/\/+$/, '');
  for (const [path, text] of widgetFiles(channel)) await f.write('config', `${DIR}/${path}`, text);
}

export async function removeWidgets(f: Files) {
  for (const n of WIDGET_NAMES) await f.remove('config', `${DIR}/${n}`);
}

/** Whether iNiR is on this computer, and whether every widget of the module is in it. */
export async function widgetStatus(f: Files): Promise<{ found: boolean; installed: boolean }> {
  const found = await f.isDir('config', 'inir');
  if (!found) return { found, installed: false };
  const have = await f.list('config', DIR);
  return { found, installed: WIDGET_NAMES.every((n) => have.includes(n)) };
}
