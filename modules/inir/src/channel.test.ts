import { describe, expect, it } from 'vitest';
import { clear, inboxDone, takeInbox, type Files } from './channel';
import { widgetFiles, WIDGET_NAMES } from './widgets';

/** The host's file functions over a map, for the module's own folder. */
function memory(): Files & { disk: Map<string, string> } {
  const disk = new Map<string, string>();
  return {
    disk,
    read: async (_r, p) => disk.get(p) ?? null,
    write: async (_r, p, t) => { disk.set(p, t); return null; },
    remove: async (_r, p) => { disk.delete(p); return null; },
    rename: async (_r, a, b) => { if (!disk.has(a)) throw new Error('missing'); disk.set(b, disk.get(a)!); disk.delete(a); return null; },
    list: async () => [...disk.keys()]
  };
}

describe('the inbox', () => {
  it('is claimed whole and kept until it is done', async () => {
    const f = memory();
    f.disk.set('inbox.jsonl', '{"task":"a"}\n');
    expect(await takeInbox(f)).toBe('{"task":"a"}\n');
    expect(f.disk.has('inbox.jsonl')).toBe(false);
    f.disk.set('inbox.jsonl', '{"task":"b"}\n'); // not marked done: the next call has both
    expect(await takeInbox(f)).toBe('{"task":"a"}\n{"task":"b"}\n');
    await inboxDone(f);
    expect(await takeInbox(f)).toBe('');
  });

  it('is empty when the widgets recorded nothing, and clearing leaves nothing', async () => {
    const f = memory();
    expect(await takeInbox(f)).toBe('');
    f.disk.set('snapshot.json', '{}');
    f.disk.set('inbox.jsonl', 'x');
    await clear(f);
    expect(f.disk.size).toBe(0);
  });
});

describe('the carried widgets', () => {
  it('are the three, each with a manifest, and point at the folder of the Vega that installs them', () => {
    expect(WIDGET_NAMES.sort()).toEqual(['vega-dates', 'vega-day', 'vega-tasks']);
    const files = widgetFiles('/data/app.vega.desktop.dev/module-data/inir');
    for (const n of WIDGET_NAMES) JSON.parse(files.find(([p]) => p === `${n}/widget.json`)![1]);
    const qml = files.filter(([p]) => p.endsWith('.qml'));
    expect(qml.some(([, t]) => t.includes('"/data/app.vega.desktop.dev/module-data/inir"'))).toBe(true);
    expect(qml.some(([, t]) => t.includes('@CHANNEL_DIR@'))).toBe(false);
  });
});
