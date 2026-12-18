import type { Host } from '../../../src/lib/modules/host';
import { setHost } from './host';
import { figureField } from './widget';
import { mountGlossary } from './figureglossary';

/** Starts the figure module: figures in notes are drawn as graphs and geometry, and a scroll that began on one stays with it. */
export function activate(host: Host) {
  setHost(host);
  const offScroll = host.scroll.registerOwner('.cm-figure-main');
  const offGlossary = host.glossary?.add({ label: 'Graphing commands', icon: 'M4 4v16h16 M7 15c3-9 6-9 8-3s3 3 5-6', mount: (root) => mountGlossary(root) }); // (absent on a Vega older than API 4)
  return { extensions: [figureField], dispose: () => { offScroll(); offGlossary?.(); } };
}
