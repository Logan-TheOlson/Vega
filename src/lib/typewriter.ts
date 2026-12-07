/** Where the line being typed on is kept while writing a note ("off" leaves scrolling alone). */
export const TYPEWRITER_MODES = ['off', 'top', 'middle', 'bottom'] as const;
export type TypewriterMode = (typeof TYPEWRITER_MODES)[number];

export const TYPEWRITER_LABELS: Record<TypewriterMode, string> = { off: 'Off', top: 'Top', middle: 'Middle', bottom: 'Bottom' };

export const normalizeTypewriter = (raw: unknown): TypewriterMode =>
  (TYPEWRITER_MODES as readonly unknown[]).includes(raw) ? (raw as TypewriterMode) : 'off';

/** How far the visible area rests from its edges, in pixels, when the line is kept at the top or bottom. */
const MARGIN = 28;
/** Differences smaller than this are not worth moving for. */
const DEAD = 8;
const FRACTION: Record<TypewriterMode, number> = { off: 0, top: 0, middle: 0.5, bottom: 1 };

/**
 * How many pixels to scroll so a line (caretTop to caretBottom) sits at the chosen place in the visible band
 * (viewTop to viewBottom), all in the same coordinates. Zero when off, or when the line is already close enough (a few pixels' difference is left alone so the view doesn't twitch).
 */
export function scrollDelta(mode: TypewriterMode, caretTop: number, caretBottom: number, viewTop: number, viewBottom: number): number {
  if (mode === 'off') return 0;
  const room = Math.max(0, viewBottom - viewTop - 2 * MARGIN);
  const target = viewTop + MARGIN + FRACTION[mode] * room;
  const delta = (caretTop + caretBottom) / 2 - target;
  return Math.abs(delta) < DEAD ? 0 : delta;
}
