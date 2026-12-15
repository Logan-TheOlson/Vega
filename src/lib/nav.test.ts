import { describe, expect, it } from 'vitest';
import { nav } from './nav.svelte';

describe('asking to see the modules', () => {
  it('counts every ask, so asking again for the same module still gets noticed', () => {
    const before = nav.modulesRequest;
    nav.openModules('figure');
    nav.openModules('figure');
    expect(nav.modulesRequest).toBe(before + 2);
    expect(nav.modulesFocus).toBe('figure');
  });
  it('can ask for the page alone', () => {
    nav.openModules('figure');
    nav.openModules();
    expect(nav.modulesFocus).toBeNull();
  });
});
