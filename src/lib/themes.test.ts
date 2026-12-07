import { describe, expect, it } from 'vitest';
import { CUSTOM_ID, DEFAULT_THEME, THEMES, THEME_KEYS, cssVars, hexToRgb, normalizeColors, normalizeSaved } from './themes';

describe('themes', () => {
  it('every theme defines every color as #rrggbb', () => {
    for (const t of THEMES) for (const [k] of THEME_KEYS) expect(t.colors[k], `${t.id}.${k}`).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('has unique ids and a default that matches the old look', () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    expect(DEFAULT_THEME.colors.bg).toBe('#07091a');
    expect(DEFAULT_THEME.colors.accent).toBe('#8ab4ff');
  });
  it('converts hex to rgb', () => { expect(hexToRgb('#8ab4ff')).toEqual([138, 180, 255]); });
  it('builds css variables, with a see-through panel and the scheme', () => {
    const v = cssVars(DEFAULT_THEME.colors, false);
    expect(v['--accent']).toBe('#8ab4ff');
    expect(v['--accent-rgb']).toBe('138, 180, 255');
    expect(v['--panel']).toBe('rgba(20, 24, 56, 0.72)');
    expect(v['--scheme']).toBe('dark');
    expect(cssVars(THEMES.find((t) => t.light)!.colors, true)['--scheme']).toBe('light');
  });
  it('repairs stored colors', () => {
    const c = normalizeColors({ bg: '#ABCDEF', accent: 'red', text: 5 });
    expect(c.bg).toBe('#abcdef');
    expect(c.accent).toBe(DEFAULT_THEME.colors.accent);
    expect(c.text).toBe(DEFAULT_THEME.colors.text);
  });
  it('falls back to following the system for unknown choices', () => {
    expect(normalizeSaved(null).id).toBe('system');
    expect(normalizeSaved({ id: 'nope' }).id).toBe('system');
    expect(normalizeSaved({ id: CUSTOM_ID, customLight: true }).customLight).toBe(true);
    expect(normalizeSaved({ id: 'forest' }).id).toBe('forest');
  });
});

describe('saved themes', () => {
  it('keeps well-formed ones, repairs their colors and drops junk', () => {
    const s = normalizeSaved({ id: 'my-a', mine: [
      { id: 'my-a', name: '  Mine ', light: true, colors: { bg: '#ABCDEF' } },
      { id: 'my-a', name: 'dup' }, { id: 'forest', name: 'clash' }, { id: 'custom', name: 'clash' }, { name: 'no id' }, 7
    ] });
    expect(s.mine).toHaveLength(1);
    expect(s.mine[0]).toMatchObject({ id: 'my-a', name: 'Mine', light: true });
    expect(s.mine[0].colors.bg).toBe('#abcdef');
    expect(s.mine[0].colors.text).toBe(DEFAULT_THEME.colors.text);
    expect(s.id).toBe('my-a');
  });
  it('falls back to the default when the chosen saved theme is gone', () => {
    expect(normalizeSaved({ id: 'my-x', mine: [] }).id).toBe('system');
  });
  it('has as many light themes as dark ones', () => {
    expect(THEMES.filter((t) => t.light)).toHaveLength(THEMES.filter((t) => !t.light).length);
  });
});

describe('heading colors', () => {
  it('are part of every theme and become --h1 … --h6', () => {
    const vars = cssVars(DEFAULT_THEME.colors, false);
    for (const n of [1, 2, 3, 4, 5, 6]) expect(vars[`--h${n}`]).toMatch(/^#[0-9a-f]{6}$/);
    expect(vars['--h1']).toBe(DEFAULT_THEME.colors.accent);
  });
  it('differ from theme to theme, following each palette', () => {
    const forest = THEMES.find((t) => t.id === 'forest')!;
    expect(forest.colors.h1).toBe(forest.colors.accent);
    expect(forest.colors.h1).not.toBe(DEFAULT_THEME.colors.h1);
  });
  it('follow the palette for colors saved before headings were part of a theme', () => {
    const old = normalizeColors({ bg: '#111111', accent: '#abcdef', accent2: '#fedcba' });
    expect(old.h1).toBe('#abcdef');
    expect(old.h2).toBe('#fedcba');
    expect(normalizeColors({ accent: '#abcdef', h1: '#123456' }).h1).toBe('#123456');
  });
});

describe('readable headings and bold', () => {
  it('gives every theme six different, readable heading colors', async () => {
    const { contrast } = await import('./color');
    for (const t of THEMES) {
      const c = t.colors, hs = [c.h1, c.h2, c.h3, c.h4, c.h5, c.h6];
      expect(new Set(hs).size, t.id).toBe(6);
      hs.forEach((h, i) => expect(contrast(h, c.bg), `${t.id} h${i + 1}`).toBeGreaterThanOrEqual(3.4));
    }
  });
  it('colors bold text with the accent, deepened only as far as it needs to read', async () => {
    const { contrast } = await import('./color');
    for (const t of THEMES) {
      const v = cssVars(t.colors, t.light)['--strong'];
      expect(contrast(v, t.colors.bg), t.id).toBeGreaterThanOrEqual(4.4);
      if (contrast(t.colors.accent, t.colors.bg) >= 4.5) expect(v, t.id).toBe(t.colors.accent);
    }
  });
});
