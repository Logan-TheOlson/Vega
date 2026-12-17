import type { Host } from '../../../src/lib/modules/host';
import { Desk } from './desk';
import { mountPanel } from './panel';

/** Starts the Windows widgets module. The widgets are made for the Windows desktop, so elsewhere it only says so. */
export function activate(host: Host) {
  if (typeof navigator === 'undefined' || !/Windows/.test(navigator.userAgent)) {
    return { dispose: host.settings.panel((root) => { Object.assign(host.el('p', 'muted set-note', root), { textContent: 'These widgets are for the Windows desktop: this module does nothing on this computer.' }); }) };
  }
  const desk = new Desk(host);
  const removePanel = host.settings.panel(mountPanel(host, desk));
  void desk.start();
  return { dispose: () => { removePanel(); desk.stop(); } };
}
