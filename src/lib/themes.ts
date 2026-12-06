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
  },
  {
    id: 'cocoa', name: 'Cocoa', light: false,
    colors: { bg: '#1c1512', glow: '#33261e', panel: '#2a201a', surface: '#30241d', raise: '#271d17', hi: '#3a2c23', chip: '#4a382c', field: '#211914', deep: '#17110e', sidebar: '#140e0b', line: '#4d3a2e', text: '#f3e6d8', muted: '#b39a86', due: '#e3c9a8', accent: '#e8a76b', accent2: '#d98c8c', danger: '#ef7d6e' }
  },
  {
    id: 'lavender-night', name: 'Lavender night', light: false,
    colors: { bg: '#17142b', glow: '#2a2450', panel: '#231f3f', surface: '#272246', raise: '#201c3a', hi: '#2f2a55', chip: '#3b3466', field: '#1c1834', deep: '#13102a', sidebar: '#100d24', line: '#3f3870', text: '#ece7ff', muted: '#a49ccc', due: '#cdc3f2', accent: '#b9a2ff', accent2: '#ffa6c9', danger: '#ff8aa0' }
  },
  {
    id: 'rainy-window', name: 'Rainy window', light: false,
    colors: { bg: '#0f1a22', glow: '#1c3140', panel: '#172733', surface: '#192d3a', raise: '#142430', hi: '#203b4b', chip: '#27475a', field: '#11202a', deep: '#0c161d', sidebar: '#0a1319', line: '#2c4a5c', text: '#dcebf2', muted: '#86a3b3', due: '#b5d1de', accent: '#7fc8d9', accent2: '#e6b98a', danger: '#f0827a' }
  },
  {
    id: 'matcha', name: 'Matcha', light: false,
    colors: { bg: '#181c14', glow: '#2a3322', panel: '#222a1c', surface: '#272f20', raise: '#1f261a', hi: '#2f3a27', chip: '#3a4730', field: '#1c2217', deep: '#14180f', sidebar: '#10140c', line: '#414f35', text: '#eaf0dc', muted: '#9fae8a', due: '#cddab5', accent: '#b5d37a', accent2: '#e9c46a', danger: '#e8826f' }
  },
  {
    id: 'peach-tea', name: 'Peach tea', light: true,
    colors: { bg: '#fbf1e6', glow: '#fff8ef', panel: '#fffaf3', surface: '#f6e7d7', raise: '#fbefe1', hi: '#f2dfcb', chip: '#ecd3b8', field: '#fffdf9', deep: '#efdcc7', sidebar: '#f4e4d2', line: '#e3cdb4', text: '#46322a', muted: '#8f7565', due: '#7a5a48', accent: '#d9714f', accent2: '#a8627a', danger: '#c8433a' }
  },
  {
    id: 'sage-paper', name: 'Sage paper', light: true,
    colors: { bg: '#f0f4ec', glow: '#fbfdf8', panel: '#fafcf6', surface: '#e6eddd', raise: '#f1f6ea', hi: '#dde7d1', chip: '#d0ddc1', field: '#fdfef9', deep: '#dfe8d3', sidebar: '#e8efe0', line: '#cfdcc0', text: '#2b3626', muted: '#74856a', due: '#55694a', accent: '#4f9a5b', accent2: '#b08a3c', danger: '#c4503f' }
  },
  {
    id: 'sky', name: 'Sky', light: true,
    colors: { bg: '#eef5fb', glow: '#fbfdff', panel: '#fafdff', surface: '#e0ecf7', raise: '#edf4fb', hi: '#d6e6f5', chip: '#c6dcf1', field: '#ffffff', deep: '#d9e8f5', sidebar: '#e3eef8', line: '#c9dcec', text: '#1d2f45', muted: '#6283a3', due: '#44668a', accent: '#2b86d9', accent2: '#4fb3b0', danger: '#d4455a' }
  },
  {
    id: 'rose-milk', name: 'Rose milk', light: true,
    colors: { bg: '#fbf0f2', glow: '#fff8f9', panel: '#fff9fa', surface: '#f6e3e7', raise: '#fbecef', hi: '#f1d9df', chip: '#ebc9d2', field: '#fffcfd', deep: '#efd7dd', sidebar: '#f5e4e8', line: '#e6cbd3', text: '#43262f', muted: '#946d78', due: '#7d4f5d', accent: '#d65a7e', accent2: '#9a6bc4', danger: '#c23b3b' }
  },
  {
    id: 'oat-latte', name: 'Oat latte', light: true,
    colors: { bg: '#f3eee6', glow: '#fbf8f3', panel: '#fcfaf6', surface: '#e9e1d4', raise: '#f2ece1', hi: '#e0d6c5', chip: '#d6c9b4', field: '#fefdfa', deep: '#e3dac9', sidebar: '#ebe4d6', line: '#d9cdb8', text: '#36302a', muted: '#85796a', due: '#6b5f4f', accent: '#a8794a', accent2: '#6f8f7a', danger: '#bb4a3d' }
  },
  {
    id: 'lavender-mist', name: 'Lavender mist', light: true,
    colors: { bg: '#f2f0fa', glow: '#fbfaff', panel: '#fcfbff', surface: '#e6e2f5', raise: '#f0eefa', hi: '#dbd6f0', chip: '#cfc8ea', field: '#fefeff', deep: '#dfdbf1', sidebar: '#e8e5f6', line: '#d4cfe9', text: '#2a2646', muted: '#7a74a3', due: '#5b5588', accent: '#7b5ce6', accent2: '#d05fa0', danger: '#cf4468' }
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
