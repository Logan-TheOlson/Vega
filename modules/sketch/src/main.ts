import { defineModule } from '../../sdk';
import { setHost } from './host';
import { sketchField } from './widget';

/** Starts the sketch module: sketches in notes are drawn on a canvas, and a scroll that began on one stays with it. */
export const activate = defineModule((host, own) => {
  setHost(host);
  own(host.scroll.registerOwner('.cm-sketch'));
  return { extensions: [sketchField] };
});
