/** How far through its cycle the moon is on a day: 0 is new, 0.5 full, and it comes round again at 1 (the cycle is about 29.53 days). */
export function moonPhase(date: Date): number {
  const days = date.getTime() / 86_400_000 + 2440587.5 - 2451550.26; // days since the new moon of 6 January 2000
  return (((days / 29.530588853) % 1) + 1) % 1;
}

export const PHASE_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
/** The name of a phase, like "Full moon" (the exact new, quarter and full moons each take about a day). */
export const phaseName = (f: number) => PHASE_NAMES[Math.round(f * 8) % 8];

/**
 * The lit part of a moon of radius `r` centred on the origin, as an SVG path (the whole disc is drawn separately, dimly).
 * Waxing moons are lit on the right and waning ones on the left; the shadow's edge is an ellipse as wide as the phase says.
 */
export function litPath(f: number, r: number): string {
  const waxing = f <= 0.5;
  const g = waxing ? f : 1 - f; // 0 new .. .5 full
  if (g < 0.01) return '';
  const k = Math.cos(2 * Math.PI * g); // 1 at new, 0 at the quarter, -1 at full
  const rx = Math.abs(k) * r;
  // the lit limb, then back along the shadow's edge: it bulges toward the lit side for a crescent, away from it for a gibbous moon
  const limb = `M0 ${-r}A${r} ${r} 0 0 ${waxing ? 1 : 0} 0 ${r}`;
  const edge = `A${rx} ${r} 0 0 ${(k > 0) === waxing ? 0 : 1} 0 ${-r}Z`;
  return limb + edge;
}
