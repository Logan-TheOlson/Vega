import { describe, expect, it } from 'vitest';
import { inlineAt, lineAlign, parseStyle, scanInline, stripAlign, styleString } from './inline';

describe('parseStyle', () => {
  it('keeps the allowed properties', () => {
    expect(styleString(parseStyle('color:#e55; font-size:18px; background-color: yellow'))).toBe('color:#e55;font-size:18px;background-color:yellow');
    expect(parseStyle('font-family:Georgia, serif').get('font-family')).toBe('Georgia, serif');
    expect(parseStyle("font-family:'Times New Roman', serif").get('font-family')).toBe("'Times New Roman', serif");
  });
  it('drops everything else', () => {
    expect(parseStyle('position:fixed;color:red').has('position')).toBe(false);
    expect(parseStyle('color:url(http://x)').size).toBe(0);
    expect(parseStyle('position:fixed').size).toBe(0);
  });
});

describe('scanInline', () => {
  it('finds spans and underline', () => {
    const t = scanInline('a <u>b</u> c <span style="color:red">d</span>');
    expect(t.map((x) => x.tag)).toEqual(['u', 'span']);
    expect(t[1].style.get('color')).toBe('red');
    expect(t[0].openTo).toBe(5);
    expect(t[0].closeFrom).toBe(6);
  });
  it('nests', () => {
    const t = scanInline('<span style="color:red"><u>x</u></span>');
    expect(t.map((x) => x.tag)).toEqual(['span', 'u']);
  });
  it('leaves unclosed tags out', () => {
    expect(scanInline('<u>never closed')).toEqual([]);
    expect(scanInline('</u> stray')).toEqual([]);
  });
});

describe('inlineAt', () => {
  it('reports what applies at a position', () => {
    const line = '<u>a</u> <span style="color:red;font-size:20px">b</span>';
    expect(inlineAt(line, 4).underline).toBe(true);
    expect(inlineAt(line, 4).style.size).toBe(0);
    const inB = line.indexOf('b</span>') + 1;
    expect(inlineAt(line, inB).style.get('font-size')).toBe('20px');
    expect(inlineAt(line, inB).underline).toBe(false);
  });
});

describe('alignment comments', () => {
  it('reads and strips them', () => {
    expect(lineAlign('Title <!--center-->')).toEqual({ align: 'center', from: 5 });
    expect(lineAlign('plain').align).toBe('left');
    expect(stripAlign('x <!--right-->')).toBe('x');
  });
});
