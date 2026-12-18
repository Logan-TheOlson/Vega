import { beforeAll, describe, expect, it } from 'vitest';
import { codeLanguage, languagesReady } from '../latex/codeLanguage';
import { LANGUAGES } from './live';

describe('code languages', () => {
  beforeAll(() => languagesReady);
  it('finds a parser for every language in the menu', () => {
    expect(LANGUAGES.filter((l) => l && !codeLanguage(l))).toEqual([]);
  });
  it('leaves a block with no name, or an unknown one, plain', () => {
    expect(codeLanguage('')).toBe(null);
    expect(codeLanguage('figure')).toBe(null);
    expect(codeLanguage('sketch')).toBe(null);
  });
  it('reads only the first word of the fence line', () => { expect(codeLanguage('python title="x"')?.name).toBe('Python'); });
});
