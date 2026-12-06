/** The colors that make up a theme, with the name shown for each in Settings. Every key becomes the CSS variable --key. */
export const THEME_KEYS = [
  ['bg', 'Background'], ['glow', 'Background glow'], ['panel', 'Panels'], ['surface', 'Raised surface'], ['raise', 'Cards'],
  ['hi', 'Hover'], ['chip', 'Badges'], ['field', 'Inputs'], ['deep', 'Deep areas'], ['sidebar', 'Sidebar'], ['line', 'Borders'],
  ['text', 'Text'], ['muted', 'Muted text'], ['due', 'Dates'], ['accent', 'Accent'], ['accent2', 'Second accent'], ['danger', 'Danger']
] as const;

export type ThemeKey = (typeof THEME_KEYS)[number][0];
export type Colors = Record<ThemeKey, string>;

export interface Theme { id: string; name: string; light: boolean; colors: Colors }

/** The panel color is drawn slightly see-through, as it always has been. */
export const PANEL_ALPHA = 0.72;

export const THEMES: Theme[] = [
  {
    id: 'vega', name: 'Vega', light: false,
    colors: { bg: '#07091a', glow: '#151a45', panel: '#141838', surface: '#151a42', raise: '#10143a', hi: '#1a1f49', chip: '#1c2260', field: '#0d1030', deep: '#0a0c24', sidebar: '#060818', line: '#262b5a', text: '#e6e9ff', muted: '#8b90c0', due: '#b9bfee', accent: '#8ab4ff', accent2: '#c79bff', danger: '#ff7a90' }
  },
  {
    id: 'graphite', name: 'Graphite', light: false,
    colors: { bg: '#121316', glow: '#1d1f24', panel: '#1c1e23', surface: '#1e2025', raise: '#1a1c20', hi: '#25282e', chip: '#2a2d34', field: '#17181c', deep: '#0f1013', sidebar: '#0e0f12', line: '#34373f', text: '#e8e9ec', muted: '#8d9099', due: '#b4b8c4', accent: '#6cb6ff', accent2: '#b8a1ff', danger: '#ff7b72' }
  },
  {
    id: 'forest', name: 'Forest', light: false,
    colors: { bg: '#07140f', glow: '#11291f', panel: '#10241b', surface: '#11261d', raise: '#0e2018', hi: '#153023', chip: '#17382a', field: '#0a1a13', deep: '#08150f', sidebar: '#050f0b', line: '#1f4a38', text: '#e2f5ea', muted: '#84a898', due: '#b3dcc6', accent: '#5fd8a0', accent2: '#c4e66a', danger: '#ff8a80' }
  },
  {
    id: 'sunset', name: 'Sunset', light: false,
    colors: { bg: '#140a14', glow: '#2b1328', panel: '#2a1426', surface: '#2b1527', raise: '#241122', hi: '#38192f', chip: '#4a2142', field: '#1b0d1a', deep: '#180b17', sidebar: '#0f070f', line: '#55284a', text: '#ffe9ef', muted: '#c093a8', due: '#f0c0cf', accent: '#ff9d6c', accent2: '#ff7eb6', danger: '#ff6b6b' }
  },
  {
    id: 'daylight', name: 'Daylight', light: true,
    colors: { bg: '#f4f6fb', glow: '#ffffff', panel: '#ffffff', surface: '#eef1fa', raise: '#f7f8fd', hi: '#e6ebf8', chip: '#dde4f7', field: '#ffffff', deep: '#e3e8f5', sidebar: '#eaeef8', line: '#d5dbea', text: '#1c2240', muted: '#6a7194', due: '#4a5280', accent: '#2f6bff', accent2: '#8a4fff', danger: '#d6334d' }
  }
];

export const DEFAULT_THEME = THEMES[0];
export const CUSTOM_ID = 'custom';

const HEX = /^#[0-9a-fA-F]{6}$/;

/** A full set of colors from whatever was stored: anything missing or not a #rrggbb color comes from `base`. */
export function normalizeColors(raw: unknown, base: Colors = DEFAULT_THEME.colors): Colors {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = { ...base };
  for (const [k] of THEME_KEYS) {
    const v = src[k];
    if (typeof v === 'string' && HEX.test(v)) out[k] = v.toLowerCase();
  }
  return out;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** The CSS variables for a set of colors: --key as written, --key-rgb as "r, g, b" (for see-through uses), plus the scheme. */
export function cssVars(colors: Colors, light: boolean): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [k] of THEME_KEYS) {
    const rgb = hexToRgb(colors[k]).join(', ');
    vars[`--${k}`] = k === 'panel' ? `rgba(${rgb}, ${PANEL_ALPHA})` : colors[k];
    vars[`--${k}-rgb`] = rgb;
  }
  vars['--scheme'] = light ? 'light' : 'dark';
  vars['--stars'] = light ? '0' : '.7';
  return vars;
}

export interface Saved { id: string; custom: Colors; customLight: boolean }

/** The stored choice, tolerating anything unreadable (it falls back to the default theme). */
export function normalizeSaved(raw: unknown): Saved {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const id = typeof r.id === 'string' && (r.id === CUSTOM_ID || THEMES.some((t) => t.id === r.id)) ? r.id : DEFAULT_THEME.id;
  return { id, custom: normalizeColors(r.custom), customLight: r.customLight === true };
}
