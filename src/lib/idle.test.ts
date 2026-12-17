import { describe, expect, it } from 'vitest';
import { watchIdle } from './idle';

function fake() {
  const classes = new Set<string>();
  const handlers: Record<string, () => void> = {};
  const state = { focus: true, visible: 'visible' };
  const doc = {
    documentElement: { classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)), remove: (c: string) => classes.delete(c) } },
    hasFocus: () => state.focus,
    get visibilityState() { return state.visible; },
    addEventListener: (e: string, f: () => void) => { handlers[`doc:${e}`] = f; },
    removeEventListener: (e: string) => { delete handlers[`doc:${e}`]; }
  };
  const env = { document: doc, addEventListener: (e: string, f: () => void) => { handlers[e] = f; }, removeEventListener: (e: string) => { delete handlers[e]; } };
  return { env: env as never, classes, handlers, state };
}

describe('watchIdle', () => {
  it('is idle while the window has lost focus or is hidden, and active again when it comes back', () => {
    const f = fake();
    const stop = watchIdle(f.env);
    expect(f.classes.has('idle')).toBe(false);
    f.state.focus = false; f.handlers.blur();
    expect(f.classes.has('idle')).toBe(true);
    f.state.focus = true; f.handlers.focus();
    expect(f.classes.has('idle')).toBe(false);
    f.state.visible = 'hidden'; f.handlers['doc:visibilitychange']();
    expect(f.classes.has('idle')).toBe(true);
    stop();
    expect(f.classes.has('idle')).toBe(false);
    expect(Object.keys(f.handlers)).toEqual([]);
  });
});
