import { hexToRgb, readable, turnHue } from './color';
export { hexToRgb };

/** The colors that make up a theme, with the name shown for each in Settings. Every key becomes the CSS variable --key. */
export const BASE_KEYS = [
  ['bg', 'Background'], ['glow', 'Background glow'], ['panel', 'Panels'], ['surface', 'Raised surface'], ['raise', 'Cards'],
  ['hi', 'Hover'], ['chip', 'Badges'], ['field', 'Inputs'], ['deep', 'Deep areas'], ['sidebar', 'Sidebar'], ['line', 'Borders'],
  ['text', 'Text'], ['muted', 'Muted text'], ['due', 'Dates'], ['accent', 'Accent'], ['accent2', 'Second accent'], ['danger', 'Danger']
] as const;

/** The color of each heading level (# to ######) in notes. */
export const HEADING_KEYS = [['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['h4', 'Heading 4'], ['h5', 'Heading 5'], ['h6', 'Heading 6']] as const;

export const THEME_KEYS = [...BASE_KEYS, ...HEADING_KEYS] as const;

export type ThemeKey = (typeof THEME_KEYS)[number][0];
export type Colors = Record<ThemeKey, string>;
type BaseColors = Record<(typeof BASE_KEYS)[number][0], string>;

/**
 * Headings take their colors from the theme's own palette, so they suit it, and each level is its own color so they stand apart:
 * the first three are the theme's accent, second accent and danger colors, the next three are the accent turned around the color wheel.
 * Each is made no dimmer than it takes to read on the background (big headings a little less than small ones).
 */
const headingsFor = (c: BaseColors): Record<(typeof HEADING_KEYS)[number][0], string> => {
  const big = (x: string) => readable(x, c.bg, 3.5), small = (x: string) => readable(x, c.bg, 4.5);
  return { h1: big(c.accent), h2: big(c.accent2), h3: small(c.danger), h4: small(turnHue(c.accent, 150)), h5: small(turnHue(c.accent, 210)), h6: small(turnHue(c.accent, 90)) };
};
const withHeadings = (c: BaseColors): Colors => ({ ...c, ...headingsFor(c) });

export interface Theme { id: string; name: string; light: boolean; colors: Colors }

/** The panel color is drawn slightly see-through, as it always has been. */
export const PANEL_ALPHA = 0.72;

export const THEMES: Theme[] = [
  {
    id: 'vega', name: 'Vega Night', light: false,
    colors: withHeadings({ bg: '#07091a', glow: '#151a45', panel: '#141838', surface: '#151a42', raise: '#10143a', hi: '#1a1f49', chip: '#1c2260', field: '#0d1030', deep: '#0a0c24', sidebar: '#060818', line: '#262b5a', text: '#e6e9ff', muted: '#8b90c0', due: '#b9bfee', accent: '#8ab4ff', accent2: '#c79bff', danger: '#ff7a90' })
  },
  {
    id: 'graphite', name: 'Graphite', light: false,
    colors: withHeadings({ bg: '#121316', glow: '#1d1f24', panel: '#1c1e23', surface: '#1e2025', raise: '#1a1c20', hi: '#25282e', chip: '#2a2d34', field: '#17181c', deep: '#0f1013', sidebar: '#0e0f12', line: '#34373f', text: '#e8e9ec', muted: '#8d9099', due: '#b4b8c4', accent: '#6cb6ff', accent2: '#b8a1ff', danger: '#ff7b72' })
  },
  {
    id: 'forest', name: 'Forest', light: false,
    colors: withHeadings({ bg: '#07140f', glow: '#11291f', panel: '#10241b', surface: '#11261d', raise: '#0e2018', hi: '#153023', chip: '#17382a', field: '#0a1a13', deep: '#08150f', sidebar: '#050f0b', line: '#1f4a38', text: '#e2f5ea', muted: '#84a898', due: '#b3dcc6', accent: '#5fd8a0', accent2: '#c4e66a', danger: '#ff8a80' })
  },
  {
    id: 'vega-dark', name: 'Vega Dark', light: false,
    colors: withHeadings({ bg: '#1c1213', glow: '#33211f', panel: '#2a1d1c', surface: '#301f1e', raise: '#271a19', hi: '#3b2825', chip: '#4a322d', field: '#211617', deep: '#170f10', sidebar: '#130c0d', line: '#4d3731', text: '#fbeadc', muted: '#b9978a', due: '#e8c4ae', accent: '#f08a63', accent2: '#d68aa4', danger: '#f0675c' })
  },
  {
    id: 'vega-light', name: 'Vega Light', light: true,
    colors: withHeadings({ bg: '#fbf1e6', glow: '#fff8ef', panel: '#fffaf3', surface: '#f6e7d7', raise: '#fbefe1', hi: '#f2dfcb', chip: '#ecd3b8', field: '#fffdf9', deep: '#efdcc7', sidebar: '#f4e4d2', line: '#e3cdb4', text: '#46322a', muted: '#8f7565', due: '#7a5a48', accent: '#d9714f', accent2: '#a8627a', danger: '#c8433a' })
  },
  {
    id: 'daylight', name: 'Daylight', light: true,
    colors: withHeadings({ bg: '#f4f6fb', glow: '#ffffff', panel: '#ffffff', surface: '#eef1fa', raise: '#f7f8fd', hi: '#e6ebf8', chip: '#dde4f7', field: '#ffffff', deep: '#e3e8f5', sidebar: '#eaeef8', line: '#d5dbea', text: '#1c2240', muted: '#6a7194', due: '#4a5280', accent: '#2f6bff', accent2: '#8a4fff', danger: '#d6334d' })
  },
  {
    id: 'cocoa', name: 'Cocoa', light: false,
    colors: withHeadings({ bg: '#1c1512', glow: '#33261e', panel: '#2a201a', surface: '#30241d', raise: '#271d17', hi: '#3a2c23', chip: '#4a382c', field: '#211914', deep: '#17110e', sidebar: '#140e0b', line: '#4d3a2e', text: '#f3e6d8', muted: '#b39a86', due: '#e3c9a8', accent: '#e8a76b', accent2: '#d98c8c', danger: '#ef7d6e' })
  },
  {
    id: 'lavender-night', name: 'Lavender night', light: false,
    colors: withHeadings({ bg: '#17142b', glow: '#2a2450', panel: '#231f3f', surface: '#272246', raise: '#201c3a', hi: '#2f2a55', chip: '#3b3466', field: '#1c1834', deep: '#13102a', sidebar: '#100d24', line: '#3f3870', text: '#ece7ff', muted: '#a49ccc', due: '#cdc3f2', accent: '#b9a2ff', accent2: '#ffa6c9', danger: '#ff8aa0' })
  },
  {
    id: 'rainy-window', name: 'Rainy window', light: false,
    colors: withHeadings({ bg: '#0f1a22', glow: '#1c3140', panel: '#172733', surface: '#192d3a', raise: '#142430', hi: '#203b4b', chip: '#27475a', field: '#11202a', deep: '#0c161d', sidebar: '#0a1319', line: '#2c4a5c', text: '#dcebf2', muted: '#86a3b3', due: '#b5d1de', accent: '#7fc8d9', accent2: '#e6b98a', danger: '#f0827a' })
  },
  {
    id: 'matcha', name: 'Matcha', light: false,
    colors: withHeadings({ bg: '#181c14', glow: '#2a3322', panel: '#222a1c', surface: '#272f20', raise: '#1f261a', hi: '#2f3a27', chip: '#3a4730', field: '#1c2217', deep: '#14180f', sidebar: '#10140c', line: '#414f35', text: '#eaf0dc', muted: '#9fae8a', due: '#cddab5', accent: '#b5d37a', accent2: '#e9c46a', danger: '#e8826f' })
  },
  {
    id: 'sage-paper', name: 'Sage paper', light: true,
    colors: withHeadings({ bg: '#f0f4ec', glow: '#fbfdf8', panel: '#fafcf6', surface: '#e6eddd', raise: '#f1f6ea', hi: '#dde7d1', chip: '#d0ddc1', field: '#fdfef9', deep: '#dfe8d3', sidebar: '#e8efe0', line: '#cfdcc0', text: '#2b3626', muted: '#74856a', due: '#55694a', accent: '#4f9a5b', accent2: '#b08a3c', danger: '#c4503f' })
  },
  {
    id: 'sky', name: 'Sky', light: true,
    colors: withHeadings({ bg: '#eef5fb', glow: '#fbfdff', panel: '#fafdff', surface: '#e0ecf7', raise: '#edf4fb', hi: '#d6e6f5', chip: '#c6dcf1', field: '#ffffff', deep: '#d9e8f5', sidebar: '#e3eef8', line: '#c9dcec', text: '#1d2f45', muted: '#6283a3', due: '#44668a', accent: '#2b86d9', accent2: '#4fb3b0', danger: '#d4455a' })
  },
  {
    id: 'rose-milk', name: 'Rose milk', light: true,
    colors: withHeadings({ bg: '#fbf0f2', glow: '#fff8f9', panel: '#fff9fa', surface: '#f6e3e7', raise: '#fbecef', hi: '#f1d9df', chip: '#ebc9d2', field: '#fffcfd', deep: '#efd7dd', sidebar: '#f5e4e8', line: '#e6cbd3', text: '#43262f', muted: '#946d78', due: '#7d4f5d', accent: '#d65a7e', accent2: '#9a6bc4', danger: '#c23b3b' })
  },
  {
    id: 'oat-latte', name: 'Oat latte', light: true,
    colors: withHeadings({ bg: '#f3eee6', glow: '#fbf8f3', panel: '#fcfaf6', surface: '#e9e1d4', raise: '#f2ece1', hi: '#e0d6c5', chip: '#d6c9b4', field: '#fefdfa', deep: '#e3dac9', sidebar: '#ebe4d6', line: '#d9cdb8', text: '#36302a', muted: '#85796a', due: '#6b5f4f', accent: '#a8794a', accent2: '#6f8f7a', danger: '#bb4a3d' })
  },
  {
    id: 'lavender-mist', name: 'Lavender mist', light: true,
    colors: withHeadings({ bg: '#f2f0fa', glow: '#fbfaff', panel: '#fcfbff', surface: '#e6e2f5', raise: '#f0eefa', hi: '#dbd6f0', chip: '#cfc8ea', field: '#fefeff', deep: '#dfdbf1', sidebar: '#e8e5f6', line: '#d4cfe9', text: '#2a2646', muted: '#7a74a3', due: '#5b5588', accent: '#7b5ce6', accent2: '#d05fa0', danger: '#cf4468' })
  },
  {
    id: 'butter', name: 'Butter', light: true,
    colors: withHeadings({ bg: '#fbf6e4', glow: '#fffdf3', panel: '#fffef7', surface: '#f4ecc9', raise: '#faf3d8', hi: '#efe5bb', chip: '#e8dca8', field: '#fffffa', deep: '#f0e7bf', sidebar: '#f4edcf', line: '#e3d8a9', text: '#3b3418', muted: '#8a7d4a', due: '#6e6234', accent: '#b7860b', accent2: '#d2693c', danger: '#c4432f' })
  }
];

export const DEFAULT_THEME = THEMES[0];
export const CUSTOM_ID = 'custom';
/** Follows the system: the default dark theme when the system is dark, Vega Light when it is light. */
export const SYSTEM_ID = 'system';
export const SYSTEM_LIGHT = 'vega-light';

/** Ids that themes had before they were renamed, so a saved choice still finds its theme. */
const RENAMED: Record<string, string> = { sunset: 'vega-dark', 'peach-tea': 'vega-light' };

const HEX = /^#[0-9a-fA-F]{6}$/;

/** A full set of colors from whatever was stored: anything missing or not a #rrggbb color comes from `base`. */
export function normalizeColors(raw: unknown, base: Colors = DEFAULT_THEME.colors): Colors {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = { ...base };
  for (const [k] of THEME_KEYS) {
    const v = src[k];
    if (typeof v === 'string' && HEX.test(v)) out[k] = v.toLowerCase();
  }
  // Colors saved before headings were part of a theme: the headings follow that theme's palette.
  const derived = headingsFor(out);
  for (const [k] of HEADING_KEYS) if (!(typeof src[k] === 'string' && HEX.test(src[k] as string))) out[k] = derived[k];
  return out;
}


/** The CSS variables for a set of colors: --key as written, --key-rgb as "r, g, b" (for see-through uses), plus the scheme. */
export function cssVars(colors: Colors, light: boolean): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [k] of THEME_KEYS) {
    const rgb = hexToRgb(colors[k]).join(', ');
    vars[`--${k}`] = k === 'panel' ? `rgba(${rgb}, ${PANEL_ALPHA})` : colors[k];
    vars[`--${k}-rgb`] = rgb;
  }
  // The background a step darker (toward the text color on light themes, toward black on dark ones), for what should sit back.
  const bg = hexToRgb(colors.bg), to = light ? hexToRgb(colors.text) : [0, 0, 0], amount = light ? 0.13 : 0.4;
  vars['--shade'] = `rgb(${bg.map((v, i) => Math.round(v + (to[i] - v) * amount)).join(', ')})`;
  vars['--strong'] = readable(colors.accent, colors.bg, 4.5); // bold text: the accent color, a little deeper where the theme's own is too pale to read
  vars['--scheme'] = light ? 'light' : 'dark';
  vars['--stars'] = light ? '0' : '.7';
  return vars;
}

/** A theme the user made and named. */
export interface MyTheme { id: string; name: string; light: boolean; colors: Colors }
export interface Saved { id: string; custom: Colors; customLight: boolean; mine: MyTheme[] }

/** The user's saved themes, tolerating junk: each needs an id and a name, and its colors are repaired. */
export function normalizeMine(raw: unknown): MyTheme[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  const out: MyTheme[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id || ids.has(r.id) || THEMES.some((t) => t.id === r.id) || r.id === CUSTOM_ID || r.id === SYSTEM_ID) continue;
    ids.add(r.id);
    out.push({ id: r.id, name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 40) : 'My theme', light: r.light === true, colors: normalizeColors(r.colors) });
  }
  return out;
}

/** The stored choice, tolerating anything unreadable (it falls back to following the system). */
export function normalizeSaved(raw: unknown): Saved {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const mine = normalizeMine(r.mine);
  const want = typeof r.id === 'string' ? RENAMED[r.id] ?? r.id : '';
  const id = want === CUSTOM_ID || want === SYSTEM_ID || THEMES.some((t) => t.id === want) || mine.some((m) => m.id === want) ? want : SYSTEM_ID;
  return { id, custom: normalizeColors(r.custom), customLight: r.customLight === true, mine };
}
