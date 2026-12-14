import type { Host } from '../../../src/lib/modules/host';
import { setHost } from './host';
import { sketchField } from './widget';

/** Starts the sketch module: sketches in notes are drawn on a canvas, and a scroll that began on one stays with it. */
export function activate(host: Host) {
  setHost(host);
  return { extensions: [sketchField], dispose: host.scroll.registerOwner('.cm-sketch') };
}
