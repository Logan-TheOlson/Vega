/** The color of each heading level (# to ######) in notes. */
export const HEADING_DEFAULTS = ['#8ab4ff', '#c79bff', '#ff8fb1', '#ffb86b', '#7be0a6', '#5fd8e6'];

/** Cleans stored colors: anything that is not a #rrggbb color falls back to that level's default. */
export function normalizeHeadingColors(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  return HEADING_DEFAULTS.map((d, i) => (typeof list[i] === 'string' && /^#[0-9a-fA-F]{6}$/.test(list[i]) ? list[i].toLowerCase() : d));
}
