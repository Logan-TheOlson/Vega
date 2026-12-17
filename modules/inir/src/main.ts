import type { Host } from '../../../src/lib/modules/host';
import { Inir } from './inir';
import { mountPanel } from './panel';

/** Starts the iNiR module. iNiR is a Linux desktop shell, so elsewhere it only says so. */
export function activate(host: Host) {
  const linux = typeof navigator !== 'undefined' && /Linux/.test(navigator.userAgent);
  if (!linux) {
    return { dispose: host.settings.panel((root) => { Object.assign(host.el('p', 'muted set-note', root), { textContent: 'iNiR is a Linux desktop shell: this module does nothing on this computer.' }); }) };
  }
  const inir = new Inir(host);
  const removePanel = host.settings.panel(mountPanel(host, inir));
  void inir.start();
  return { dispose: () => { removePanel(); inir.stop(); } };
}
