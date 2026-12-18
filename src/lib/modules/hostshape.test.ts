import { describe, expect, it } from 'vitest';
import { API_VERSION, makeHost } from './host';
import rustDownloads from '../../../src-tauri/src/modules_net.rs?raw';

const kind = (v: unknown) => (typeof v === 'function' ? 'function' : typeof v);
/** The names a module can reach and what each is, one level into a namespace. The editor libraries (`cm`) are not ours: only their three names count; likewise KaTeX, of which modules use `renderToString`. */
function shape(host: Record<string, unknown>): Record<string, unknown> {
  const names = (o: Record<string, unknown>) => Object.keys(o).sort();
  return Object.fromEntries(names(host).map((k) => {
    const v = host[k] as Record<string, unknown>;
    if (k === 'cm') return [k, names(v)];
    if (k === 'katex') return [k, { renderToString: kind(v.renderToString) }];
    return [k, v && typeof v === 'object' ? Object.fromEntries(names(v).map((n) => [n, kind(v[n])])) : kind(v)];
  }));
}

describe('what a module is handed', () => {
  it('has the shape the modules already installed were made for', () => {
    // If this fails, an installed module may break. Adding a name is fine (update this); renaming, removing or changing
    // what a name is, is a break: raise API_VERSION in host.ts and say so in modules/README.md.
    expect(API_VERSION).toBe(4);
    expect(shape(makeHost() as never)).toEqual({
      apiVersion: 'number',
      app: { data: 'function', onSaved: 'function', ready: 'function', tick: 'function' },
      cm: ['commands', 'state', 'view'],
      color: { css: 'function' },
      desktop: { onAction: 'function', onMoved: 'function', openApp: 'function', sync: 'function' },
      el: 'function',
      files: { isDir: 'function', list: 'function', path: 'function', read: 'function', remove: 'function', rename: 'function', write: 'function' },
      focus: { field: 'object', touches: 'function' },
      glossary: { add: 'function' },
      insert: { blocks: 'function' },
      katex: { renderToString: 'function' },
      pinch: { addTarget: 'function' },
      scroll: { owns: 'function', registerOwner: 'function' },
      settings: { panel: 'function' },
      snapshot: { DATES_WINDOW_DAYS: 'object', DEFAULT_DATES_WINDOW: 'number', SNAPSHOT_VERSION: 'number', applyTicks: 'function', buildSnapshot: 'function', parseInbox: 'function' },
      source: { active: 'function', field: 'object' },
      snippets: { current: 'function', find: 'function' },
      storage: { get: 'function', set: 'function' },
      strokes: { COLOR: 'object', bounds: 'function', cleanStroke: 'function', distToSegment: 'function', round1: 'function', simplify: 'function', strokePath: 'function', touches: 'function' }
    });
  });

  it('is the same API version the app\'s download check (modules_net.rs) allows', () => {
    const rust = rustDownloads.match(/^const API_VERSION: u64 = (\d+);/m);
    expect(Number(rust?.[1])).toBe(API_VERSION);
  });

  it('hands a module plain copies of the notes\' data', () => {
    expect(makeHost('x').app.data()).toMatchObject({ subjects: [], tasks: [], events: [] });
  });
});
