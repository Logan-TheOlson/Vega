import { describe, expect, it, vi } from 'vitest';
import { defineModule, heldHost, onlyOn } from './index';

const fakeHost = (over: any = {}) => ({ settings: { panel: vi.fn(() => () => log.push('panel off')) }, el: vi.fn(() => ({})), ...over }) as any;
const log: string[] = [];

describe('defineModule', () => {
  it('hands back the extensions and undoes what was registered, last first', () => {
    log.length = 0;
    const act = defineModule((_h, own) => { own(() => log.push('a')); own(() => log.push('b')); own(undefined); return { extensions: [1 as any] }; })(fakeHost());
    expect(act.extensions).toEqual([1]);
    act.dispose!();
    expect(log).toEqual(['b', 'a']);
    act.dispose!(); // a second call does nothing more
    expect(log).toEqual(['b', 'a']);
  });
  it('has no extensions when the setup gives none', () => {
    expect(defineModule(() => {})(fakeHost()).extensions).toBeUndefined();
  });
});

describe('heldHost', () => {
  it('reads through to the host once it is set', () => {
    const { host, setHost } = heldHost();
    setHost({ apiVersion: 4 } as any);
    expect(host.apiVersion).toBe(4);
  });
});

describe('onlyOn', () => {
  it('lets a module run on the computer it is for, and otherwise only shows a note', () => {
    const h = fakeHost();
    const own = vi.fn();
    vi.stubGlobal('navigator', { userAgent: 'X11; Linux' });
    expect(onlyOn(h, own, /Linux/, 'n')).toBe(true);
    expect(h.settings.panel).not.toHaveBeenCalled();
    expect(onlyOn(h, own, /Windows/, 'n')).toBe(false);
    expect(h.settings.panel).toHaveBeenCalledOnce();
    expect(own).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
