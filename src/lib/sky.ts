import { isSceneId, SCENE_IDS, type SceneId } from './skyscenes';

/** The parts of the night sky behind page headers that can each be switched off. */
export type SkyParts = { stars: boolean; shooting: boolean; constellations: boolean };

export const SKY_PARTS = [
  { key: 'stars', label: 'Stars', note: 'The twinkling stars scattered across the sky.' },
  { key: 'shooting', label: 'Shooting stars', note: 'The occasional shooting star.' },
  { key: 'constellations', label: 'The scene', note: "The page's constellation, moon, aurora, comet, planets and orbits." }
] as const satisfies readonly { key: keyof SkyParts; label: string; note: string }[];

/** A scene, or a different one each time the page is opened. */
export type SceneChoice = SceneId | 'random';

/** Which scene each page shows: Today, Calendar, subjects in general, and any subject that has its own. */
export type SkyScenes = { today: SceneChoice; calendar: SceneChoice; subjects: SceneChoice; bySubject: Record<string, SceneChoice> };

/** `varied`: the scene sits at a different place along the header each time a page is opened, rather than in the middle. */
export type SkySettings = SkyParts & { scenes: SkyScenes; varied: boolean };

export const defaultScenes = (): SkyScenes => ({ today: 'north', calendar: 'orrery', subjects: 'lyra', bySubject: {} });
export const defaultSky = (): SkySettings => ({ stars: true, shooting: true, constellations: true, scenes: defaultScenes(), varied: true });

const choice = (v: unknown, fallback: SceneChoice): SceneChoice => (v === 'random' || isSceneId(v) ? v : fallback);

/** Anything missing or not a yes/no is left on; a scene that is missing or unknown goes back to the page's usual one. */
export function normalizeSky(raw: unknown): SkySettings {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const s = r.scenes && typeof r.scenes === 'object' ? (r.scenes as Record<string, unknown>) : {};
  const d = defaultScenes();
  const bySubject: Record<string, SceneChoice> = {};
  if (s.bySubject && typeof s.bySubject === 'object') {
    for (const [id, v] of Object.entries(s.bySubject as Record<string, unknown>)) if (v === 'random' || isSceneId(v)) bySubject[id] = v;
  }
  return {
    stars: r.stars !== false, shooting: r.shooting !== false, constellations: r.constellations !== false, varied: r.varied !== false,
    scenes: { today: choice(s.today, d.today), calendar: choice(s.calendar, d.calendar), subjects: choice(s.subjects, d.subjects), bySubject }
  };
}

/** The choice that applies to a page: 'today', 'calendar', or a subject's id. */
export function choiceFor(scenes: SkyScenes, page: 'today' | 'calendar' | { subject: string }): SceneChoice {
  if (page === 'today') return scenes.today;
  if (page === 'calendar') return scenes.calendar;
  return scenes.bySubject[page.subject] ?? scenes.subjects;
}

/** A random scene; `pick` is a number in [0, 1). */
export const randomScene = (pick: number = Math.random()): SceneId => SCENE_IDS[Math.min(SCENE_IDS.length - 1, Math.floor(pick * SCENE_IDS.length))];
