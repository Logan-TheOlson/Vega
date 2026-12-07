/** Rules for checking for a new version. Pure, so they are easy to test (the checking itself is in update.svelte.ts). */

/** How long to wait between automatic checks. */
export const CHECK_EVERY_HOURS = 6;

/** Whether it is time for another automatic check: never checked, or long enough ago (a clock set back counts as time). */
export function shouldCheck(lastCheck: number | null, now: number, hours = CHECK_EVERY_HOURS): boolean {
  return lastCheck === null || now < lastCheck || now - lastCheck >= hours * 3_600_000;
}

/** How much of a download is done, from 0 to 1 (0 while the size is not known). */
export function fraction(done: number, total: number | null | undefined): number {
  return total && total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
}
