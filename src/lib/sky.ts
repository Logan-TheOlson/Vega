/** The parts of the night sky behind page headers that can each be switched off. */
export type SkyParts = { stars: boolean; shooting: boolean; constellations: boolean };

export const SKY_PARTS = [
  { key: 'stars', label: 'Stars', note: 'The twinkling stars scattered across the sky.' },
  { key: 'shooting', label: 'Shooting stars', note: 'The occasional shooting star.' },
  { key: 'constellations', label: 'Constellations', note: "The page's constellation (with Vega), the Great Bear's lines, the ringed planet and the planets' orbits." }
] as const satisfies readonly { key: keyof SkyParts; label: string; note: string }[];

export const defaultSky = (): SkyParts => ({ stars: true, shooting: true, constellations: true });

/** Anything missing or not a yes/no is left on. */
export function normalizeSky(raw: unknown): SkyParts {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { stars: r.stars !== false, shooting: r.shooting !== false, constellations: r.constellations !== false };
}
