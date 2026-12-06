import { describe, expect, it } from 'vitest';
import { cleanTag, hasTag, normalizeTags, suggestTags, tagsInText } from './tags';

describe('cleanTag', () => {
  it('turns what was typed into a tag', () => {
    expect(cleanTag('#exam')).toBe('exam');
    expect(cleanTag('  Week 3 review ')).toBe('Week-3-review');
    expect(cleanTag('exam/final')).toBe('exam/final');
    expect(cleanTag('café')).toBe('café');
    expect(cleanTag('end-')).toBe('end');
  });
  it('refuses what cannot be a tag', () => {
    for (const bad of ['', '#', '123', 'a.b', 'a,b', '###', '-/']) expect(cleanTag(bad)).toBeNull();
  });
});

describe('normalizeTags', () => {
  it('keeps good tags once each and drops the rest', () => {
    expect(normalizeTags(['a', 'A', '#b', 5, null, 'c d', '1'])).toEqual(['a', 'b', 'c-d']);
    expect(normalizeTags('nope')).toEqual([]);
    expect(normalizeTags(undefined)).toEqual([]);
  });
});

describe('tagsInText (notes from before tags had a place of their own)', () => {
  it('finds tags written in the text, once each, in order', () => {
    expect(tagsInText('Study #exam and #Chem, then #exam again. (#week3/review)')).toEqual(['exam', 'Chem', 'week3/review']);
    expect(tagsInText('#start of line\n#next')).toEqual(['start', 'next']);
  });
  it('leaves other uses of # alone', () => {
    expect(tagsInText('# Heading\n## Two')).toEqual([]);
    expect(tagsInText('item #1 and #2024 and #')).toEqual([]);
    expect(tagsInText('see https://x.test/page#section and a#b')).toEqual([]);
    expect(tagsInText('<span style="color:#e55">red</span>')).toEqual([]);
    expect(tagsInText('[link](https://x.test/#frag) ![i](images/a.png)')).toEqual([]);
  });
  it('skips code and math', () => {
    expect(tagsInText('use `#notatag` here')).toEqual([]);
    expect(tagsInText('```\n#in code\n```\n#out')).toEqual(['out']);
    expect(tagsInText('$a #b c$ and $$\n#d\n$$ #real')).toEqual(['real']);
  });
});

describe('matching and suggestions', () => {
  it('matches a tag or one nested under it, ignoring case', () => {
    expect(hasTag(['Exam/Final'], 'exam')).toBe(true);
    expect(hasTag(['exam'], 'EXAM')).toBe(true);
    expect(hasTag(['examples'], 'exam')).toBe(false);
  });
  it('suggests known tags that continue what was typed, most used first', () => {
    const known = [{ tag: 'exam', count: 5 }, { tag: 'example', count: 2 }, { tag: 'chem', count: 1 }];
    expect(suggestTags('ex', known)).toEqual(['exam', 'example']);
    expect(suggestTags('#EXAM', known)).toEqual(['example']); // the exact tag itself is not suggested
    expect(suggestTags('', known, 2)).toEqual(['exam', 'example']);
  });
});
