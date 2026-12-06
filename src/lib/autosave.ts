/** How often an open note is saved on its own (besides when it is closed), in minutes. 0 means as you type, after a short pause. */
export const AUTOSAVE_MINUTES = [0, 1, 5, 10, 30, 60] as const;
export const DEFAULT_AUTOSAVE = 0;

export function normalizeMinutes(v: unknown): number {
  return typeof v === 'number' && (AUTOSAVE_MINUTES as readonly number[]).includes(v) ? v : DEFAULT_AUTOSAVE;
}
