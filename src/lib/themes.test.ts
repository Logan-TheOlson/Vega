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
  it('falls back to the default theme for unknown choices', () => {
    expect(normalizeSaved(null).id).toBe('vega');
    expect(normalizeSaved({ id: 'nope' }).id).toBe('vega');
    expect(normalizeSaved({ id: CUSTOM_ID, customLight: true }).customLight).toBe(true);
    expect(normalizeSaved({ id: 'forest' }).id).toBe('forest');
  });
});
