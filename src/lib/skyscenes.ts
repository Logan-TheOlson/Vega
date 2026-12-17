/** The scenes a page header's night sky can show. Pure data: Skyline draws them. */
export type Pt = [x: number, y: number, r: number];

/**
 * `stars` are relative to the scene's middle ([x, y, radius]; radius 0 draws the logo star) and `links` join them by index.
 * `zone` is how far either side of the middle the scattered stars keep clear. `extra` is something drawn besides stars:
 * a planet, orbits, a moon, clouds, an aurora or a comet.
 */
export type Scene = {
  id: string;
  label: string;
  note: string;
  animated: boolean;
  stars: Pt[];
  links: [number, number][];
  guides: [number, number, number, number][];
  zone: number;
  extra?: 'planet' | 'orbits' | 'moon' | 'clouds' | 'aurora' | 'comet' | 'halos' | 'saturn' | 'galaxy' | 'eclipse' | 'shower' | 'jupiter' | 'binary' | 'satellite' | 'blackhole';
};

const none = { stars: [] as Pt[], links: [] as [number, number][], guides: [] as [number, number, number, number][], zone: 0 };

export const SCENES = [
  { id: 'lyra', label: 'Lyra and Vega', note: 'The constellation with Vega as the app’s logo star.', animated: false,
    stars: [[-26, 12, 0], [-6, 6, 1.4], [-2, 17, 1.5], [14, 23, 1.4], [8, 34, 1.5], [26, 35, 1.3]], links: [[0, 1], [0, 2], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5]], guides: [], zone: 52 },
  { id: 'north', label: 'The Great Bear', note: 'Ursa Major, its pointer line heading up toward Polaris, and a ringed planet.', animated: false, extra: 'planet',
    stars: [[-71.0, 25.4, 1.3], [-51.5, 18.6, 1.5], [-31.7, 15.2, 1.6], [-9.2, 15.7, 1.4], [-5.3, 30.6, 1.3], [21.9, 27.4, 1.5], [25.4, 10.2, 1.6], [38.8, 4.8, 1.1], [53.6, 1.8, 1.1], [68.9, 4.7, 1.3], [54.4, 10.2, 1.0], [36.8, 25.2, 1.0], [54.7, 27.9, 1.3], [39.8, 15.7, 1.0], [56.3, 18.4, 1.0], [71.7, 23.0, 1.3], [-22.8, 33.0, 1.0], [-39.8, 37.8, 1.3], [-24.7, 24.7, 1.0], [-41.8, 30.4, 1.3], [-51.8, 14.8, 0.7]],
    links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3], [6, 7], [7, 8], [8, 9], [9, 10], [10, 7], [5, 11], [11, 12], [6, 13], [13, 14], [14, 15], [4, 16], [16, 17], [3, 18], [18, 19]], guides: [[21.9, 27.4, 27.3, 1]], zone: 0 },
  { id: 'orrery', label: 'Orrery', note: 'A star with planets going round it on flat orbits.', animated: true, extra: 'orbits',
    stars: [[0, 20, 0]], links: [], guides: [], zone: 14 },
  { id: 'orion', label: 'Orion', note: 'The hunter: shoulders, belt and feet.', animated: false,
    stars: [[-13, 7, 1.6], [12, 9, 1.4], [5, 20, 1.2], [0, 21, 1.3], [-5, 22, 1.3], [-11, 35, 1.3], [13, 34, 1.6], [0, 2, 0.9]],
    links: [[0, 4], [1, 2], [4, 3], [3, 2], [4, 5], [2, 6], [7, 0], [7, 1]], guides: [], zone: 30 },
  { id: 'cygnus', label: 'The Swan', note: 'Cygnus, the Northern Cross.', animated: false,
    stars: [[0, 5, 1.6], [0, 18, 1.4], [0, 35, 1.2], [-19, 12, 1.1], [18, 24, 1.1]],
    links: [[0, 1], [1, 2], [3, 1], [1, 4]], guides: [], zone: 28 },
  { id: 'cassiopeia', label: 'Cassiopeia', note: 'The W-shaped queen.', animated: false,
    stars: [[-30, 10, 1.3], [-15, 27, 1.5], [0, 15, 1.4], [15, 29, 1.5], [31, 9, 1.3]],
    links: [[0, 1], [1, 2], [2, 3], [3, 4]], guides: [], zone: 38 },
  { id: 'pleiades', label: 'Pleiades', note: 'A tight, softly glowing cluster of stars.', animated: true, extra: 'halos',
    stars: [[-12, 17, 1.6], [-4, 12, 1.4], [3, 19, 1.5], [10, 14, 1.3], [-1, 26, 1.2], [14, 24, 1.1], [-9, 28, 1.0]], links: [], guides: [], zone: 24 },
  { id: 'moon', label: 'Crescent moon', note: 'A thin moon with its dark side faintly showing.', animated: false, extra: 'moon', ...none, zone: 20 },
  { id: 'drift', label: 'Moon and clouds', note: 'A moon with thin clouds drifting slowly past.', animated: true, extra: 'clouds', ...none, zone: 20 },
  { id: 'aurora', label: 'Aurora', note: 'Slow curtains of light swaying across the sky.', animated: true, extra: 'aurora', ...none },
  { id: 'comet', label: 'Comet', note: 'A comet crossing the whole sky, once in a long while.', animated: true, extra: 'comet', ...none },
  { id: 'scorpius', label: 'The Scorpion', note: 'Scorpius, its claws, red Antares and a curling tail.', animated: false,
    stars: [[-34, 6, 1.1], [-28, 10, 1.2], [-24, 15, 1.2], [-14, 18, 1.7], [-6, 24, 1.2], [2, 30, 1.2], [12, 34, 1.2], [22, 33, 1.3], [29, 27, 1.3], [31, 20, 1.1], [-29, 19, 1.0]],
    links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [10, 2]], guides: [], zone: 44 },
  { id: 'crux', label: 'Southern Cross', note: 'Crux, the small bright cross of the south.', animated: false,
    stars: [[0, 5, 1.6], [0, 33, 1.6], [-12, 20, 1.4], [12, 17, 1.4], [6, 26, 0.8]], links: [[0, 1], [2, 3]], guides: [], zone: 26 },
  { id: 'leo', label: 'The Lion', note: 'Leo: the sickle of its head and mane, and its tail.', animated: false,
    stars: [[-30, 31, 1.6], [-27, 22, 1.2], [-25, 14, 1.2], [-18, 8, 1.3], [-9, 6, 1.2], [-6, 12, 1.2], [28, 16, 1.5], [14, 12, 1.3], [12, 25, 1.3]],
    links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 7], [7, 6], [6, 8], [8, 7], [5, 8]], guides: [], zone: 40 },
  { id: 'draco', label: 'The Dragon', note: 'Draco, a long winding body with a four-star head.', animated: false,
    stars: [[-52, 10, 1.3], [-44, 6, 1.3], [-40, 13, 1.3], [-49, 16, 1.2], [-30, 20, 1.1], [-20, 28, 1.2], [-8, 31, 1.2], [4, 26, 1.1], [12, 18, 1.2], [24, 14, 1.2], [36, 18, 1.3], [46, 26, 1.1], [56, 30, 1.1], [66, 26, 1.0]],
    links: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13]], guides: [], zone: 0 },
  { id: 'pegasus', label: 'Pegasus', note: 'The Great Square, with the chain of Andromeda trailing off one corner.', animated: false,
    stars: [[-14, 10, 1.5], [14, 8, 1.4], [16, 32, 1.4], [-12, 30, 1.4], [-27, 26, 1.2], [-41, 21, 1.3], [-55, 17, 1.1], [28, 14, 1.2], [40, 20, 1.2], [52, 17, 1.1]],
    links: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6], [1, 7], [7, 8], [8, 9]], guides: [], zone: 0 },
  { id: 'gemini', label: 'The Twins', note: 'Gemini: Castor and Pollux side by side.', animated: false,
    stars: [[-18, 6, 1.5], [-14, 16, 1.1], [-6, 24, 1.2], [4, 32, 1.2], [14, 35, 1.1], [-6, 8, 1.6], [0, 16, 1.1], [8, 22, 1.2], [18, 28, 1.2], [26, 31, 1.1]],
    links: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [8, 9], [1, 6], [2, 7], [0, 5]], guides: [], zone: 36 },
  { id: 'taurus', label: 'The Bull', note: 'Taurus: red Aldebaran, the long horns and the Pleiades nearby.', animated: false,
    stars: [[0, 22, 1.8], [-10, 14, 1.2], [-14, 20, 1.2], [-8, 29, 1.2], [36, 6, 1.5], [32, 35, 1.3], [-40, 8, 0.9], [-36, 12, 0.9], [-33, 7, 0.9]],
    links: [[1, 0], [0, 3], [0, 4], [0, 5], [1, 2], [2, 3]], guides: [], zone: 0 },
  { id: 'perseus', label: 'Perseus', note: 'The hero, with Mirfak and the winking star Algol.', animated: false,
    stars: [[14, 5, 1.2], [6, 10, 1.3], [0, 15, 1.7], [-4, 23, 1.2], [-14, 28, 1.4], [-6, 33, 1.2], [12, 22, 1.1]],
    links: [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5], [2, 6]], guides: [], zone: 26 },
  { id: 'dipper', label: 'The Little Bear', note: 'Ursa Minor: the Little Dipper, its handle ending at Polaris.', animated: false,
    stars: [[-36, 30, 1.6], [-24, 27, 1.0], [-14, 22, 1.0], [-4, 17, 1.2], [6, 13, 1.2], [12, 22, 1.4], [1, 25, 1.2]],
    links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]], guides: [], zone: 0 },
  { id: 'teapot', label: 'The Teapot', note: 'Sagittarius: the famous teapot, with spout, lid and handle.', animated: false,
    stars: [[-26, 14, 1.2], [-14, 18, 1.3], [-10, 30, 1.6], [6, 32, 1.4], [12, 22, 1.2], [14, 12, 1.3], [-4, 10, 1.3], [25, 17, 1.5], [-3, 4, 0.9]],
    links: [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 1], [0, 1], [0, 6], [4, 7], [7, 5], [6, 8]], guides: [], zone: 0 },
  { id: 'centaurus', label: 'The Centaur', note: 'Centaurus, ending in the bright pointers Hadar and Alpha.', animated: false,
    stars: [[50, 32, 1.8], [52, 22, 1.7], [36, 18, 1.3], [24, 10, 1.2], [22, 24, 1.3], [8, 16, 1.4], [-6, 24, 1.4], [-16, 14, 1.2], [-14, 32, 1.3], [-30, 20, 1.5], [-44, 12, 1.2], [-56, 18, 1.1]],
    links: [[1, 2], [2, 4], [4, 5], [2, 3], [3, 5], [5, 7], [5, 6], [6, 8], [6, 9], [9, 10], [10, 11], [7, 9], [0, 4]], guides: [], zone: 0 },
  { id: 'saturn', label: 'Ringed planet', note: 'A large ringed planet on its own.', animated: false, extra: 'saturn', ...none, zone: 24 },
  { id: 'galaxy', label: 'Galaxy', note: 'A faint galaxy that slowly brightens and fades.', animated: true, extra: 'galaxy', ...none, zone: 34 },
  { id: 'eclipse', label: 'Eclipse', note: 'A dark disc with a corona that pulses gently.', animated: true, extra: 'eclipse', ...none, zone: 20 },
  { id: 'shower', label: 'Meteor shower', note: 'Meteors streaming out from a single point.', animated: true, extra: 'shower', ...none },
  { id: 'jupiter', label: 'Jupiter and moons', note: 'A banded giant planet with four moons swinging to and fro.', animated: true, extra: 'jupiter', ...none, zone: 62 },
  { id: 'binary', label: 'Binary stars', note: 'Two stars circling each other.', animated: true, extra: 'binary', ...none, zone: 28 },
  { id: 'satellite', label: 'Satellite pass', note: 'A satellite crossing the sky, blinking as it tumbles.', animated: true, extra: 'satellite', ...none },
  { id: 'blackhole', label: 'Black hole', note: 'A dark disc ringed by a glowing, softly pulsing disk of gas.', animated: true, extra: 'blackhole', ...none, zone: 26 },
  { id: 'plain', label: 'Plain stars', note: 'Just the stars.', animated: false, ...none }
] as const satisfies readonly Scene[];

export type SceneId = (typeof SCENES)[number]['id'];
export const SCENE_IDS = SCENES.map((s) => s.id) as SceneId[];
export const sceneOf = (id: SceneId): Scene => SCENES.find((s) => s.id === id)!;
export const isSceneId = (v: unknown): v is SceneId => typeof v === 'string' && (SCENE_IDS as string[]).includes(v);
