import { defineModule, onlyOn } from '../../sdk';
import { Desk } from './desk';
import { mountPanel } from './panel';

/** Starts the Windows widgets module. The widgets are made for the Windows desktop, so elsewhere it only says so. */
export const activate = defineModule((host, own) => {
  if (!onlyOn(host, own, /Windows/, 'These widgets are for the Windows desktop: this module does nothing on this computer.')) return;
  const desk = new Desk(host);
  own(host.settings.panel(mountPanel(host, desk)));
  void desk.start();
  own(() => desk.stop());
});
