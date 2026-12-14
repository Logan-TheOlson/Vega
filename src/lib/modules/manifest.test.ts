import { describe, expect, it } from 'vitest';
import { parseManifest } from './manifest';

const good = { id: 'figure', name: 'Figure', version: '1.0.0', apiVersion: 1, widgets: [{ fence: 'figure', label: 'Figure', icon: 'M4 4v16h16', starter: '```figure\n```' }] };
const bad = (change: object) => parseManifest({ ...good, ...change });

describe('parseManifest', () => {
  it('reads a good manifest', () => {
    expect(parseManifest(good)).toEqual({ ok: { ...good, description: '' } });
    expect(parseManifest({ ...good, widgets: undefined })).toMatchObject({ ok: { widgets: [] } });
  });

  it('refuses what a module must get right', () => {
    for (const change of [{ id: 'Fig ure' }, { id: undefined }, { version: '1.0' }, { name: '' }, { apiVersion: 0 }, { apiVersion: 1.5 }, { apiVersion: '1' }, { widgets: 'x' }]) {
      expect(bad(change), JSON.stringify(change)).toHaveProperty('error');
    }
    expect(parseManifest(null)).toHaveProperty('error');
  });

  it('checks each widget: fence, label, icon, and a starter that begins with its fence', () => {
    const w = good.widgets[0];
    for (const x of [{ fence: 'Fig' }, { label: '' }, { icon: '<script>' }, { icon: 'M4 4 url(x)' }, { starter: '```other\n```' }, { starter: 'figure' }]) {
      expect(bad({ widgets: [{ ...w, ...x }] }), JSON.stringify(x)).toHaveProperty('error');
    }
    expect(bad({ widgets: [w, w] })).toHaveProperty('error');
  });
});
