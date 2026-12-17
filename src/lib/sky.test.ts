import { describe, expect, it } from 'vitest';
import { choiceFor, defaultSky, normalizeSky, randomScene } from './sky';
import { SCENE_IDS } from './skyscenes';

describe('night sky settings', () => {
  it('keeps each page on its usual scene by default', () => {
    expect(defaultSky().scenes).toEqual({ today: 'north', calendar: 'orrery', subjects: 'lyra', bySubject: {} });
  });
  it('reads the old settings (parts only) with default scenes', () => {
    expect(normalizeSky({ stars: false })).toEqual({ ...defaultSky(), stars: false });
  });
  it('drops unknown scenes and keeps good ones', () => {
    const s = normalizeSky({ scenes: { today: 'moon', calendar: 'nope', subjects: 'random', bySubject: { a: 'comet', b: 'bad' } } });
    expect(s.scenes).toEqual({ today: 'moon', calendar: 'orrery', subjects: 'random', bySubject: { a: 'comet' } });
  });
  it('a subject follows the general choice unless it has its own', () => {
    const { scenes } = normalizeSky({ scenes: { subjects: 'aurora', bySubject: { a: 'orion' } } });
    expect(choiceFor(scenes, { subject: 'a' })).toBe('orion');
    expect(choiceFor(scenes, { subject: 'b' })).toBe('aurora');
  });
  it('random covers every scene and never runs off the end', () => {
    expect(randomScene(0)).toBe(SCENE_IDS[0]);
    expect(randomScene(0.999999)).toBe(SCENE_IDS[SCENE_IDS.length - 1]);
    expect(randomScene(1)).toBe(SCENE_IDS[SCENE_IDS.length - 1]);
  });
});
