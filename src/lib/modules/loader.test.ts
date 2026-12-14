import { describe, expect, it } from 'vitest';
import { ModuleLoader, moduleUrl, type Deps, type Registry } from './loader';

/** A fake app: a registry, the modules' files as functions, and a log of what was started and removed. */
function setup(reg: Registry, mods: Record<string, unknown>, extra: Partial<Deps> = {}) {
  const log: string[] = [];
  const d: Deps = {
    invoke: (async (cmd: string, a: any) => {
      if (cmd === 'modules_state') return structuredClone(reg);
      if (cmd === 'modules_set_enabled') { reg.modules[a.id].enabled = a.enabled; return; }
      if (cmd === 'modules_uninstall') { delete reg.modules[a.id]; reg.removed.push(a.id); return; }
      if (cmd === 'modules_verify') return [];
      throw new Error(cmd);
    }) as Deps['invoke'],
    importModule: async (url) => {
      const m = mods[url.split('?')[0]];
      if (m instanceof Error) throw m;
      if (!m) throw new Error('Importing a module script failed.');
      log.push('import ' + url);
      return m as never;
    },
    addStyle: async (url) => { log.push('style+ ' + url); return () => log.push('style- ' + url); },
    makeHost: () => ({ apiVersion: 1 }),
    apiVersion: 1,
    windows: false,
    lastViolation: () => undefined,
    ...extra
  };
  return { loader: new ModuleLoader(d), log };
}
const widget = (fence: string) => ({ fence, label: fence, icon: 'M4 4h16', starter: '```' + fence + '\n```' });
const manifest = (id: string, version: string, api = 1, fences: string[] = []) => ({ id, name: id, version, apiVersion: api, widgets: fences.map(widget) });
const entry = (version = '1.0.0', enabled = true, css = false, api = 1, fences: string[] = [], id = 'x') => ({ version, enabled, manifest: manifest(id, version, api, fences), files: { 'main.js': 'h', ...(css && { 'style.css': 's' }) } });
const url = (id: string, f = 'main.js', v = '1.0.0') => moduleUrl(id, v, f, false);

describe('moduleUrl', () => {
  it('uses the custom scheme, or its http form on Windows', () => {
    expect(moduleUrl('figure', '1.2.0', 'main.js', false)).toBe('vegamod://localhost/figure/1.2.0/main.js');
    expect(moduleUrl('figure', '1.2.0', 'main.js', true)).toBe('http://vegamod.localhost/figure/1.2.0/main.js');
  });
});

describe('ModuleLoader', () => {
  it('starts the enabled modules and gathers their extensions', async () => {
    const ext = [{ ext: 1 }];
    const { loader } = setup({ modules: { a: entry(), b: entry('1.0.0', false) }, removed: [] }, { [url('a')]: { activate: (h: any) => (h.apiVersion === 1 ? ext : []) }, [url('b')]: { activate: () => [] } });
    await loader.start();
    expect(loader.list.map((m) => [m.id, m.status])).toEqual([['a', 'active'], ['b', 'off']]);
    expect(loader.extensions).toEqual(ext);
  });

  it('adds a module\'s stylesheet, and removes it when the module is switched off, with the extensions', async () => {
    const reg: Registry = { modules: { a: entry('1.0.0', true, true) }, removed: [] };
    let disposed = 0;
    const { loader, log } = setup(reg, { [url('a')]: { activate: () => ({ extensions: [1], dispose: () => disposed++ }) } });
    await loader.start();
    expect(log).toContain('style+ ' + url('a', 'style.css'));
    await loader.setEnabled('a', false);
    expect(log).toContain('style- ' + url('a', 'style.css'));
    expect(disposed).toBe(1);
    expect(loader.extensions).toEqual([]);
    expect(loader.list[0].status).toBe('off');
    await loader.setEnabled('a', true);
    expect(loader.list[0].status).toBe('active');
    expect(loader.extensions).toEqual([1]);
  });

  it('marks a module that throws as failed and leaves the others running', async () => {
    const { loader } = setup({ modules: { a: entry(), b: entry() }, removed: [] }, { [url('a')]: { activate: () => { throw new Error('boom'); } }, [url('b')]: { activate: () => [2] } });
    await loader.start();
    const [a, b] = loader.list;
    expect([a.status, a.error]).toEqual(['failed', 'boom']);
    expect(b.status).toBe('active');
    expect(loader.extensions).toEqual([2]);
  });

  it('removes the stylesheet of a module that fails after adding it', async () => {
    const { loader, log } = setup({ modules: { a: entry('1.0.0', true, true) }, removed: [] }, { [url('a')]: { activate: () => { throw new Error('x'); } } });
    await loader.start();
    expect(log).toContain('style- ' + url('a', 'style.css'));
  });

  it('says why: a changed file first, then a blocked load, then the error', async () => {
    const base = { modules: { a: entry() }, removed: [] };
    let r = setup(base, {}, { invoke: (async (c: string) => (c === 'modules_state' ? base : ['main.js'])) as Deps['invoke'] });
    await r.loader.start();
    expect(r.loader.list[0].error).toBe('Failed the integrity check: main.js changed since it was installed.');
    r = setup(base, {}, { lastViolation: () => "script-src-elem: vegamod://x" });
    await r.loader.start();
    expect(r.loader.list[0].error).toContain("Blocked by the app's security policy");
    r = setup(base, {});
    await r.loader.start();
    expect(r.loader.list[0].error).toBe('Importing a module script failed.');
  });

  it('fails a module with no activate function', async () => {
    const { loader } = setup({ modules: { a: entry() }, removed: [] }, { [url('a')]: {} });
    await loader.start();
    expect(loader.list[0].error).toBe('The module has no activate function.');
  });

  it('fetches again at every start, so a changed file is caught', async () => {
    const { loader, log } = setup({ modules: { a: entry() }, removed: [] }, { [url('a')]: { activate: () => [] } });
    await loader.start();
    await loader.setEnabled('a', false);
    await loader.setEnabled('a', true);
    const imports = log.filter((l) => l.startsWith('import'));
    expect(imports.length).toBe(2);
    expect(new Set(imports).size).toBe(2);
  });

  it('stops and forgets an uninstalled module', async () => {
    const { loader } = setup({ modules: { a: entry() }, removed: [] }, { [url('a')]: { activate: () => [1] } });
    await loader.start();
    await loader.uninstall('a');
    expect(loader.list).toEqual([]);
    expect(loader.extensions).toEqual([]);
  });

  it('restarts a module when a new version is installed', async () => {
    const reg: Registry = { modules: { a: entry('1.0.0') }, removed: [] };
    const { loader } = setup(reg, { [url('a')]: { activate: () => [1] }, [url('a', 'main.js', '1.1.0')]: { activate: () => [2] } });
    await loader.start();
    reg.modules.a = entry('1.1.0');
    await loader.start();
    expect(loader.list[0].version).toBe('1.1.0');
    expect(loader.extensions).toEqual([2]);
  });

  it('offers the widgets of running modules for the Insert menu, and only those', async () => {
    const { loader } = setup({ modules: { a: entry('1.0.0', true, false, 1, ['hello'], 'a'), b: entry('1.0.0', false, false, 1, ['other'], 'b') }, removed: [] }, { [url('a')]: { activate: () => [] }, [url('b')]: { activate: () => [] } });
    await loader.start();
    expect(loader.widgets.map((w) => [w.moduleId, w.fence, w.label])).toEqual([['a', 'hello', 'hello']]);
    await loader.setEnabled('a', false);
    expect(loader.widgets).toEqual([]);
  });

  it('does not start a module made for a newer app', async () => {
    const { loader, log } = setup({ modules: { a: entry('1.0.0', true, false, 2) }, removed: [] }, { [url('a')]: { activate: () => [1] } });
    await loader.start();
    expect(loader.list[0].status).toBe('incompatible');
    expect(loader.list[0].error).toContain('newer Vega');
    expect(log).toEqual([]);
  });

  it('does not start a module with a bad manifest', async () => {
    const { loader } = setup({ modules: { a: { version: '1.0.0', enabled: true, manifest: { id: 'a' }, files: {} } }, removed: [] }, { [url('a')]: { activate: () => [1] } });
    await loader.start();
    expect(loader.list[0].status).toBe('failed');
    expect(loader.list[0].error).toContain('manifest');
  });

  it('lets one module own a fence: a second claimant fails and the first keeps running', async () => {
    const { loader } = setup({ modules: { a: entry('1.0.0', true, false, 1, ['draw'], 'a'), b: entry('1.0.0', true, false, 1, ['draw'], 'b') }, removed: [] }, { [url('a')]: { activate: () => [1] }, [url('b')]: { activate: () => [2] } });
    await loader.start();
    expect(loader.list.map((m) => m.status)).toEqual(['active', 'failed']);
    expect(loader.list[1].error).toContain('already belongs');
    expect(loader.extensions).toEqual([1]);
  });
});

describe('installing from the module list', () => {
  it('asks for the update form only when it is an update, and starts what was installed', async () => {
    const reg: Registry = { modules: {}, removed: [] };
    const calls: unknown[] = [];
    const { loader } = setup(reg, { [url('x')]: { activate: () => [] } }, {
      invoke: (async (cmd: string, a: any) => {
        if (cmd === 'modules_state') return structuredClone(reg);
        if (cmd === 'modules_install_from_index') { calls.push(a); reg.modules.x = entry('1.0.0') as never; return 'x'; }
        throw new Error(cmd);
      }) as Deps['invoke']
    });
    await loader.start();
    await loader.installFromIndex('x');
    await loader.installFromIndex('x', true);
    expect(calls).toEqual([{ id: 'x', update: false }, { id: 'x', update: true }]);
    expect(loader.list.find((m) => m.id === 'x')?.status).toBe('active');
  });
});
