import { describe, expect, it } from 'vitest';

import { createFormattedText, type NoteLink, type Range } from './formatted-text';
import { hasNoteLinks, parseMarkup, removeMarkup, serializeMarkup } from './markup';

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
    '<a href="k3f9x2ab">a</a>b'.repeat(50_000),
    '<a href="k3f9x2ab"><b>'.repeat(50_000),
    `<a${' href="k3f9x2ab"'.repeat(50_000)}`,
    `<a x="${' href='.repeat(50_000)}"`,
  ])('reads a strange long text fast', (text) => {
    const startTime = performance.now();
    parseMarkup(text);
    serializeMarkup(parseMarkup(`${text}>`));
    hasNoteLinks(`${text}>`);

    expect(performance.now() - startTime).toBeLessThan(500);
  });
});

describe('links to notes', () => {
  it('are read together with bold text', () => {
    const markup = 'One <a href="k3f9x2ab">t<b>w</b>o</a><a href="p7m1q8zd">!</a>';

    expect(parseMarkup(markup)).toEqual({
      text: 'One two!',
      boldRanges: [{ start: 5, end: 6 }],
      links: [
        { start: 4, end: 7, noteId: 'k3f9x2ab' },
        { start: 7, end: 8, noteId: 'p7m1q8zd' },
      ],
    });
    expect(serializeMarkup(parseMarkup(markup))).toBe(markup);
    expect(removeMarkup(markup)).toBe('One two!');
    expect(hasNoteLinks(markup)).toBe(true);
  });

  const link = (text: string): string => `<a href="k3f9x2ab">${text}</a>`;

  it.each([
    ['a missing end', '<a href="k3f9x2ab">a', link('a')],
    ['a missing start', 'a</a>b', 'ab'],
    ['no text', 'a<a href="k3f9x2ab"></a>b', 'ab'],
    [
      'tags that cross each other',
      '<b>a<a href="k3f9x2ab">b</b>c</a>',
      `<b>a</b>${link('<b>b</b>c')}`,
    ],
    ['the same link twice', link('a') + link('b'), link('ab')],
    [
      'a link inside a link',
      `<a href="k3f9x2ab">a<a href="https://example.com">b</a>c</a>`,
      `${link('a')}bc`,
    ],
    ['other attributes', '<a onclick="run()" style="top: 0" href="k3f9x2ab">a</a>', link('a')],
  ])('are corrected when there is %s', (_name, markup, result) => {
    expect(serializeMarkup(parseMarkup(markup))).toBe(result);
  });

  it.each([
    'https://example.com',
    '//example.com',
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'java&#115;cript:alert(1)',
    'data:text/html,x',
    'file:///C:/Windows',
    'af-note-tree://x',
    '../k3f9x2ab',
    '..\\..\\x',
    '#k3f9x2ab',
    'k3f9x2ab/',
    ' k3f9x2ab',
    'k3f9x2ab\u0000',
    'K3F9X2AB',
    'k3f9x2а'.concat('b'),
    'k3f9x2a',
    'k3f9x2abc',
    '__proto__',
    'constructor',
    '',
  ])('never lead to %j', (address) => {
    for (const markup of [
      `<a href="${address}">a</a>`,
      `<a href='${address}'>a</a>`,
      `<a href="${address}" title="k3f9x2ab">a</a>`,
      `<a href="${address}" data-href="k3f9x2ab">a</a>`,
    ]) {
      expect(parseMarkup(markup).links, markup).toBeUndefined();
      expect(hasNoteLinks(markup), markup).toBe(false);
      expect(serializeMarkup(parseMarkup(markup))).not.toMatch(/<a /);
    }
  });

  it('are not made from text that only looks like a link', () => {
    const text = '<a href="k3f9x2ab">a</a>';
    const markup = serializeMarkup({ text });

    expect(markup).toBe('&lt;a href="k3f9x2ab">a&lt;/a>');
    expect(parseMarkup(markup)).toEqual({ text });
    expect(hasNoteLinks(markup)).toBe(false);
    expect(parseMarkup('<<b></b>a href="k3f9x2ab">a').links).toBeUndefined();
  });

  it('have only ids of notes, whatever is written in the file', () => {
    const parts = [
      '<a href="k3f9x2ab">',
      '<a href="javascript:run()">',
      '<a ',
      'href="k3f9x2ab"',
      'href=',
      'onclick="run()"',
      '</a>',
      '<b>',
      '</b>',
      '<img src=x onerror=run()>',
      '<script>',
      '&lt;',
      '&amp;',
      '<',
      '>',
      '"',
      "'",
      ' ',
      'k3f9x2ab',
      '/',
    ];
    const random = createRandom();

    for (let i = 0; i < 50_000; i++) {
      const markup = Array.from({ length: random(12) }, () => parts[random(parts.length)]).join('');
      const formattedText = parseMarkup(markup);
      const result = serializeMarkup(formattedText);

      for (const { noteId } of formattedText.links ?? []) {
        expect(noteId, markup).toMatch(/^[a-z0-9]{8}$/);
      }

      expect(removeMarkup(result), markup).toBe(formattedText.text);
      expect(parseMarkup(result), markup).toEqual(formattedText);
      expect(hasNoteLinks(result), markup).toBe(formattedText.links !== undefined);
    }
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
      'href="k3f9x2ab"',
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

      const links: NoteLink[] = [];

      for (let start = random(8); start < text.length;) {
        const end = start + random(8);
        links.push({ start, end, noteId: random(2) === 0 ? 'k3f9x2ab' : 'p7m1q8zd' });
        start = end + random(3);
      }

      const formattedText = createFormattedText(text, boldRanges, links);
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
