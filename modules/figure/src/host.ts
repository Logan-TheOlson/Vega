import type { Host } from '../../../src/lib/modules/host';
import { heldHost } from '../../sdk';

/** What Vega gave this module when it started (set once, by `activate`). */
export const { host, setHost } = heldHost();

/** Makes an element (the host's `el`, for use anywhere in the module). */
export const el: Host['el'] = ((...a: Parameters<Host['el']>) => host.el(...a)) as Host['el'];
