import { describe, expect, it } from 'vitest';
import { inline, markdown } from './minimarkdown';

describe('inline', () => {
  it('marks bold, italic, code and links', () => {
    expect(inline('a **b** and *c* and _d_')).toBe('a <strong>b</strong> and <em>c</em> and <em>d</em>');
    expect(inline('a `figure` block')).toBe('a <code>figure</code> block');
    expect(inline('see [docs](https://example.com/a?b=1&c=2)')).toBe('see <a href="https://example.com/a?b=1&amp;c=2" rel="noreferrer">docs</a>');
  });
  it('leaves code alone and does not mark inside it', () => {
    expect(inline('`**x** <b>`')).toBe('<code>**x** &lt;b&gt;</code>');
    expect(inline('snake_case_name and 2*3*4')).not.toContain('<em>');
  });
  it('never lets text become markup', () => {
    expect(inline('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(inline('[x](javascript:alert(1))')).not.toContain('<a');
    expect(inline('[x](https://a.com/"onmouseover="x)')).toMatch(/^<a href="[^"]*" rel="noreferrer">x<\/a>$/); // (a quote in the address cannot end the attribute)
  });
});

describe('markdown', () => {
  it('renders headings, paragraphs and lists', () => {
    const html = markdown('# Figures\n\nVega draws\nfigures.\n\n## Using\n\n- one\n- two **bold**\n\n1. first\n2. second');
    expect(html).toBe('<h4>Figures</h4><p>Vega draws figures.</p><h5>Using</h5><ul><li>one</li><li>two <strong>bold</strong></li></ul><ol><li>first</li><li>second</li></ol>');
  });
  it('keeps fenced code as it is, escaped', () => {
    expect(markdown('```\na < b\n# not a heading\n```')).toBe('<pre><code>a &lt; b\n# not a heading</code></pre>');
  });
  it('renders quotes and ends a paragraph at a list', () => {
    expect(markdown('> note\n> more')).toBe('<blockquote>note more</blockquote>');
    expect(markdown('Intro\n- a')).toBe('<p>Intro</p><ul><li>a</li></ul>');
  });
  it('copes with nothing', () => expect(markdown('')).toBe(''));
});
