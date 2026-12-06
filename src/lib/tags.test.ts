import { describe, expect, it } from 'vitest';
import { hasTag, tagCounts, tagRanges, tagsIn } from './tags';

describe('tagsIn', () => {
  it('finds tags in text, once each, in order', () => {
    expect(tagsIn('Study #exam and #Chem, then #exam again. (#week3/review)')).toEqual(['exam', 'Chem', 'week3/review']);
    expect(tagsIn('#start of line\n#next')).toEqual(['start', 'next']);
  });
  it('leaves other uses of # alone', () => {
    expect(tagsIn('# Heading\n## Two')).toEqual([]);
    expect(tagsIn('item #1 and #2024 and #')).toEqual([]);
    expect(tagsIn('see https://x.test/page#section and a#b')).toEqual([]);
    expect(tagsIn('<span style="color:#e55">red</span>')).toEqual([]);
    expect(tagsIn('[link](https://x.test/#frag) ![i](images/a.png)')).toEqual([]);
  });
  it('skips code and math', () => {
    expect(tagsIn('use `#notatag` here')).toEqual([]);
    expect(tagsIn('```\n#in code\n```\n#out')).toEqual(['out']);
    expect(tagsIn('$a #b c$ and $$\n#d\n$$ #real')).toEqual(['real']);
  });
  it('allows letters of any language and trims trailing marks', () => {
    expect(tagsIn('#café #日本語 #end- #a_b')).toEqual(['café', '日本語', 'end', 'a_b']);
    expect(tagsIn('well #done. and #done!')).toEqual(['done']);
  });
});

describe('tag ranges, matching and counts', () => {
  it('gives the place of each tag in a line', () => {
    expect(tagRanges('go #a and #b/c.')).toEqual([{ from: 3, to: 5, tag: 'a' }, { from: 10, to: 14, tag: 'b/c' }]);
    expect(tagRanges('plain')).toEqual([]);
  });
  it('matches a tag or one nested under it, ignoring case', () => {
    expect(hasTag(['Exam/Final'], 'exam')).toBe(true);
    expect(hasTag(['exam'], 'EXAM')).toBe(true);
    expect(hasTag(['examples'], 'exam')).toBe(false);
  });
  it('counts notes per tag, most used first', () => {
    expect(tagCounts(['#a #b', '#a', '#A #c'])).toEqual([{ tag: 'a', count: 3 }, { tag: 'b', count: 1 }, { tag: 'c', count: 1 }]);
  });
});
