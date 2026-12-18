import { KEYS } from './persist';

/** Rules for checking for a new version. Pure, so they are easy to test (the checking itself is in update.svelte.ts). */

/** How long to wait between automatic checks. */
export const CHECK_EVERY_HOURS = 1;

/** Whether it is time for another automatic check: never checked, or long enough ago (a clock set back counts as time). */
export function shouldCheck(lastCheck: number | null, now: number, hours = CHECK_EVERY_HOURS): boolean {
  return lastCheck === null || now < lastCheck || now - lastCheck >= hours * 3_600_000;
}

/** Whether Vega may check for updates by itself (on by default; a check you start by hand always works). Kept on this device. */
export function autoCheckOn(store: Pick<Storage, 'getItem'> = localStorage): boolean {
  try { return store.getItem(KEYS.autoUpdateCheck) !== 'off'; } catch { return true; }
}
export function setAutoCheck(on: boolean, store: Pick<Storage, 'setItem'> = localStorage) {
  try { store.setItem(KEYS.autoUpdateCheck, on ? 'on' : 'off'); } catch {}
}

/** How much of a download is done, from 0 to 1 (0 while the size is not known). */
export function fraction(done: number, total: number | null | undefined): number {
  return total && total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
}
