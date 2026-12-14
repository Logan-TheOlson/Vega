import type { Host } from '../../../src/lib/modules/host';

/** What Vega gave this module when it started (set once, by `activate`). */
export let host: Host;
export const setHost = (h: Host) => { host = h; };
