import type { Extension } from '@codemirror/state';
import type { Host } from '../../src/lib/modules/host';

/** What a module hands back from `activate`: editor extensions, and how to stop. (The module API, `host.ts`, is unchanged.) */
export type Activation = { extensions?: Extension[]; dispose?: () => void };

/** Registers something to be undone when the module is switched off (a registration, a timer, a window). */
export type Own = (undo: (() => void) | void) => void;

/**
 * The `activate` of a module. `setup` gets the host and `own`; whatever it passes to `own` is undone, last first, when the
 * module is switched off, so a module never has to build its own `dispose`. It may return `extensions`.
 */
export function defineModule(setup: (host: Host, own: Own) => { extensions?: Extension[] } | void): (host: Host) => Activation {
  return (host) => {
    const undo: (() => void)[] = [];
    const out = setup(host, (f) => { if (f) undo.push(f); });
    return { ...(out && out.extensions ? { extensions: out.extensions } : {}), dispose: () => { while (undo.length) undo.pop()!(); } };
  };
}

/**
 * For modules whose code is spread over many files: `host` is usable anywhere once `setHost` has been called from
 * `activate`. Make one per module, in its `host.ts`.
 */
export function heldHost(): { host: Host; setHost: (h: Host) => void } {
  let current: Host | undefined;
  const host = new Proxy({} as Host, { get: (_, key) => (current as any)?.[key] });
  return { host, setHost: (h) => { current = h; } };
}

/**
 * For a module made for one kind of computer: on any other, the panel in Settings says so and nothing else runs.
 * Returns false (with the panel registered, undone by `own`) when it does not apply, so `activate` can stop there.
 */
export function onlyOn(host: Host, own: Own, test: RegExp, note: string): boolean {
  if (typeof navigator !== 'undefined' && test.test(navigator.userAgent)) return true;
  own(host.settings.panel((root) => { Object.assign(host.el('p', 'muted set-note', root), { textContent: note }); }));
  return false;
}
