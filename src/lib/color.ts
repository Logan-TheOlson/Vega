/** Small color helpers for themes: mixing, hue changes, and keeping a color readable on a background. All colors are #rrggbb. */
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** `a` a fraction `t` of the way to `b`. */
export const mix = (a: string, b: string, t: number) => { const y = hexToRgb(b); return toHex(hexToRgb(a).map((v, i) => v + (y[i] - v) * t)); };

const luminance = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** How far apart two colors read, from 1 (the same) to 21 (black on white); 4.5 is comfortable for body-size text. */
export const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const isLight = (hex: string) => luminance(hex) > 0.4;

/** `fg`, darkened (on a light background) or lightened (on a dark one) only as far as it takes to reach `min` contrast with `bg`. */
export function readable(fg: string, bg: string, min: number): string {
  const to = isLight(bg) ? '#000000' : '#ffffff';
  let c = fg;
  for (let t = 0; t <= 1 && contrast(c, bg) < min; t += 0.04) c = mix(fg, to, t);
  return c;
}

/** `hex` with its hue turned by `degrees` and its saturation held within [lo, hi] (lightness kept). */
export function turnHue(hex: string, degrees: number, lo = 0.45, hi = 0.7): string {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0;
  if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  const s = Math.max(lo, Math.min(hi, d ? d / (1 - Math.abs(2 * l - 1)) : 0));
  const hh = (((h + degrees) % 360) + 360) % 360, c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = l - c / 2;
  const [R, G, B] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([(R + m) * 255, (G + m) * 255, (B + m) * 255]);
}
