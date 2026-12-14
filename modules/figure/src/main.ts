import type { Host } from '../../../src/lib/modules/host';
import { setHost } from './host';
import { figureField } from './widget';

/** Starts the figure module: figures in notes are drawn as graphs and geometry, and a scroll that began on one stays with it. */
export function activate(host: Host) {
  setHost(host);
  return { extensions: [figureField], dispose: host.scroll.registerOwner('.cm-figure-main') };
}
