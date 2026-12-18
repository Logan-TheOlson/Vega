import { defineModule, onlyOn } from '../../sdk';
import { Inir } from './inir';
import { mountPanel } from './panel';

/** Starts the iNiR module. iNiR is a Linux desktop shell, so elsewhere it only says so. */
export const activate = defineModule((host, own) => {
  if (!onlyOn(host, own, /Linux/, 'iNiR is a Linux desktop shell: this module does nothing on this computer.')) return;
  const inir = new Inir(host);
  own(host.settings.panel(mountPanel(host, inir)));
  void inir.start();
  own(() => inir.stop());
});
