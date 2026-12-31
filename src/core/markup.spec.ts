import { describe, expect, it } from 'vitest';

import { createFormattedText, type Range } from './formatted-text';
import { parseMarkup, removeMarkup, serializeMarkup } from './markup';

describe('parseMarkup', () => {
  it('reads bold text', () => {
    expect(parseMarkup('One <b>two</b> three')).toEqual({
      text: 'One two three',
      boldRanges: [{ start: 4, end: 7 }],
    });
  });

  it.each([
    ['nested tags', '<b>a<b>b</b>c</b>d', '<b>abc</b>d'],
    ['a missing end', 'a<b>bc', 'a<b>bc</b>'],
    ['a missing start', 'a</b>bc', 'abc'],
    ['tags without text', 'a<b></b>b', 'ab'],
    ['tags next to each other', '<b>a</b><b>b</b>', '<b>ab</b>'],
    ['capital letters and spaces', '<B >a</B >b', '<b>a</b>b'],
    ['attributes', '<b style="color: red" onclick=\'run()\'>a</b>b', '<b>a</b>b'],
  ])('accepts %s', (_name, markup, result) => {
    expect(serializeMarkup(parseMarkup(markup))).toBe(result);
  });

  it.each([
    ['<div>a</div>', 'a'],
    ['a<br>b<br/>c<BR />d', 'abcd'],
    ['<strong>a</strong> <i>b</i> <u class=x>c</u>', 'a b c'],
    ['<a href="https://example.com/?a=1&b=2">link</a>', 'link'],
    ['<script>alert(1)</script>', 'alert(1)'],
    ['<script async src="https://example.com/a.js"></script>a', 'a'],
    ['a<img src=x onerror=alert(1)>', 'a'],
    ['a<img src=x onerror="[1].map(() => alert(1))">', 'a'],
    ['a<svg/>b<svg onload=\'alert("1")\'>c', 'abc'],
    ['<iframe srcdoc="&#60;script>">a</iframe>', 'a'],
    ['<input disabled><video controls loop>a', 'a'],
    ['<style>a</style\t>', 'a'],
  ])('removes the tags of %j', (markup, text) => {
    expect(parseMarkup(markup)).toEqual({ text });
    expect(removeMarkup(markup)).toBe(text);
  });

  it.each([
    'a < b and c > d',
    'a<b and c>d',
    'if (i<s && p>q)',
    'Array<string>, Map<K, V>, Promise<void>',
    '<user@example.com> <https://example.com>',
    '<my-element> <!-- comment --> <>',
    '<div',
    'a <- b -> c <= d >= e',
    '&amp; &lt; &gt; &nbsp; &lt;x> &amp;lt;',
  ])('keeps text that is not a tag: %j', (text) => {
    expect(parseMarkup(text)).toEqual({ text });
    expect(serializeMarkup({ text })).toBe(text);
    expect(removeMarkup(text)).toBe(text);
  });

  it('does not take what is left for new tags', () => {
    const formattedText = parseMarkup('<scr<b></b>ipt>alert(1)</scr<i>ipt>');

    expect(formattedText).toEqual({ text: '<script>alert(1)</script>' });
    expect(serializeMarkup(formattedText)).toBe('&lt;script>alert(1)&lt;/script>');
  });

  it.each([
    '<b'.repeat(50_000),
    `<div${' a'.repeat(50_000)}`,
    `<div${' '.repeat(50_000)}`,
    `<div a="${' b='.repeat(50_000)}`,
    `<div a=${'&amp;'.repeat(50_000)}`,
    `&${'amp;'.repeat(50_000)}`,
  ])('reads a strange long text fast', (text) => {
    const startTime = performance.now();
    parseMarkup(text);
    parseMarkup(`${text}>`);

    expect(performance.now() - startTime).toBeLessThan(500);
  });
});

describe('serializeMarkup', () => {
  it.each([
    ['<div>', '&lt;div>'],
    ['<b>a</b>', '&lt;b>a&lt;/b>'],
    ['&lt;div>', '&amp;lt;div>'],
    ['&amp;lt;div>', '&amp;amp;lt;div>'],
  ])('escapes %j, which is only text', (text, markup) => {
    expect(serializeMarkup({ text })).toBe(markup);
    expect(parseMarkup(markup)).toEqual({ text });
    expect(removeMarkup(markup)).toBe(text);
  });

  it('never loses any text or format', () => {
    const parts = [
      '<',
      '>',
      '/',
      '&',
      'lt;',
      'amp;',
      'b',
      'div',
      'a',
      'x',
      ' ',
      '=',
      '"',
      "'",
      '|',
    ];
    const random = createRandom();

    for (let i = 0; i < 50_000; i++) {
      const text = Array.from({ length: random(16) }, () => parts[random(parts.length)]).join('');
      const boldRanges: Range[] = [];

      for (let start = random(8); start < text.length; start += random(8)) {
        const end = start + random(8);
        boldRanges.push({ start, end });
        start = end;
      }

      const formattedText = createFormattedText(text, boldRanges);
      const markup = serializeMarkup(formattedText);
      expect(parseMarkup(markup), markup).toEqual(formattedText);
      expect(removeMarkup(markup), markup).toBe(text);
    }
  });
});

/** The same numbers in every run. */
function createRandom(): (limit: number) => number {
  let seed = 1;

  return (limit) => {
    seed = (seed * 48_271) % 2_147_483_647;

    return seed % limit;
  };
}
