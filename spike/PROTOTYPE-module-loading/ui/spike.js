// PROTOTYPE, throwaway
const { invoke, convertFileSrc } = window.__TAURI__.core;
const R = { violations: [], tests: {} };
document.addEventListener('securitypolicyviolation', (e) => R.violations.push({ blocked: e.blockedURI, directive: e.violatedDirective }));
const t = async (name, f) => { try { R.tests[name] = { ok: true, v: await f() }; } catch (e) { R.tests[name] = { ok: false, err: String(e && e.message || e) }; } };
const host = { tag: 'host' };
const load = async (url) => (await import(url)).activate(host);
(async () => {
  R.ua = navigator.userAgent;
  R.metaCsp = !!document.querySelector('meta[http-equiv="Content-Security-Policy"]');
  const dir = await invoke('prepare');
  const a = (v) => convertFileSrc(dir + '/figure/main.js') + (v ? '?v=' + v : '');
  const b = (v) => 'vegamod://localhost/figure/main.js' + (v ? '?v=' + v : '');
  R.urls = { asset: a(), vegamod: b() };
  await t('A0 asset import, no relative import', async () => (await import(convertFileSrc(dir + '/figure/solo.js'))).activate());
  await t('A asset import', () => load(a()));
  R.helperUrl = new URL('./helper.js', a()).href;
  await t('B vegamod import', () => load(b()));
  await t('C blob import', async () => {
    const u = URL.createObjectURL(new Blob(['export const activate=()=>"blob-ok"'], { type: 'text/javascript' }));
    return (await import(u)).activate();
  });
  await invoke('tamper');
  await new Promise((r) => setTimeout(r, 100));
  await t('D asset after tamper', () => load(a(2)));
  await t('E vegamod after tamper', () => load(b(2)));
  document.body.textContent = JSON.stringify(R, null, 1);
  await invoke('report', { json: JSON.stringify(R, null, 1) });
})();
