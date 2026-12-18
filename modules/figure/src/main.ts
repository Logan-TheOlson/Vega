import { defineModule } from '../../sdk';
import { setHost } from './host';
import { figureField } from './widget';
import { mountGlossary } from './figureglossary';

/** Starts the figure module: figures in notes are drawn as graphs and geometry, and a scroll that began on one stays with it. */
export const activate = defineModule((host, own) => {
  setHost(host);
  own(host.scroll.registerOwner('.cm-figure-main'));
  own(host.glossary?.add({ label: 'Graphing commands', icon: 'M4 4v16h16 M7 15c3-9 6-9 8-3s3 3 5-6', mount: (root) => mountGlossary(root) })); // (absent on a Vega older than API 4)
  return { extensions: [figureField] };
});
