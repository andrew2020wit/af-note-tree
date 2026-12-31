import {
  createFormattedText,
  type FormattedText,
  type Range,
  splitIntoSegments,
} from './formatted-text';

/**
 * Names of one letter are also names of variables. Attributes without a value do not count after
 * them, so `a<b and c>d` is not a tag.
 */
const shortTagNames = 'abipqsu';

/** Everything that HTML has or had, except for names of one letter. Other names stay as text. */
const longTagNames = [
  'abbr|acronym|address|applet|area|article|aside|audio|base|basefont|bdi|bdo|bgsound|big|blink',
  'blockquote|body|br|button|canvas|caption|center|cite|code|col|colgroup|data|datalist|dd|del',
  'details|dfn|dialog|dir|div|dl|dt|em|embed|fieldset|figcaption|figure|font|footer|form|frame',
  'frameset|h1|h2|h3|h4|h5|h6|head|header|hgroup|hr|html|iframe|image|img|input|ins|isindex|kbd',
  'keygen|label|legend|li|link|listing|main|map|mark|marquee|math|menu|menuitem|meta|meter|nav',
  'nobr|noembed|noframes|noscript|object|ol|optgroup|option|output|param|picture|plaintext|pre',
  'progress|rb|rp|rt|rtc|ruby|samp|script|search|section|select|selectedcontent|slot|small|source',
  'span|strike|strong|style|sub|summary|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead',
  'time|title|tr|track|tt|ul|var|video|wbr|xmp',
].join('|');

const escapedBracketSource = '&(?:amp;)*lt;';
const lineBreakSource = String.raw`\n\v\f\r\u0085\u2028\u2029`;

/**
 * Without `<`, also an escaped one. So a tag never has another tag inside, and neither escaping nor
 * the tags added by `serializeMarkup` can make two parts of a text into a new tag.
 */
function createValueSource(forbiddenCharacters: string): string {
  return `(?:(?!${escapedBracketSource})[^<${forbiddenCharacters}${lineBreakSource}])`;
}

const valueSource = [
  `"${createValueSource('"')}*"`,
  `'${createValueSource("'")}*'`,
  `${createValueSource(String.raw`>"'=\x60 \t`)}+`,
].join('|');
const attributeNameSource = String.raw`[ \t]+[a-z_:@][\w:.@-]*`;
const attributeValueSource = String.raw`[ \t]*=[ \t]*(?:${valueSource})`;

/**
 * A tag, or the same text with an escaped bracket. It never goes over a line break. Every place of
 * the text is read once, so a strange text cannot make it slow.
 */
const tagPattern = new RegExp(
  `(?<bracket><|${escapedBracketSource})(?<rest>(?<slash>/?)(?:` +
    `(?<shortName>[${shortTagNames}])(?:${attributeNameSource}${attributeValueSource})*|` +
    `(?:${longTagNames})(?:${attributeNameSource}(?:${attributeValueSource})?)*` +
    String.raw`)[ \t]*/?>)`,
  'gi',
);

/**
 * Reads text that has `<b>` for bold. All other HTML tags are removed, and so are the attributes of
 * the allowed one. Text between tags always stays.
 *
 * The result is never read as HTML: it is only text and ranges. So whatever is left in it, it
 * cannot run as code.
 */
export function parseMarkup(markup: string): FormattedText {
  const boldRanges: Range[] = [];
  let text = '';
  let position = 0;
  let boldDepth = 0;
  let boldStart = 0;

  for (const match of findTags(markup)) {
    const { bracket = '', rest = '', slash, shortName } = match.groups ?? {};
    text += markup.slice(position, match.index);
    position = match.index + match[0].length;

    if (bracket !== '<') {
      text += unescapeBracket(bracket) + rest;
    } else if (shortName?.toLowerCase() === 'b') {
      if (slash === '') {
        boldStart = boldDepth === 0 ? text.length : boldStart;
        boldDepth++;
      } else if (boldDepth > 0) {
        boldDepth--;

        if (boldDepth === 0) {
          boldRanges.push({ start: boldStart, end: text.length });
        }
      }
    }
  }

  text += markup.slice(position);

  if (boldDepth > 0) {
    boldRanges.push({ start: boldStart, end: text.length });
  }

  return createFormattedText(text, boldRanges);
}

/** The reverse of `parseMarkup`. Text that only looks like a tag is escaped, so it is not lost. */
export function serializeMarkup(formattedText: FormattedText): string {
  return splitIntoSegments(formattedText)
    .map(({ text, isBold }) => (isBold ? `<b>${escapeTags(text)}</b>` : escapeTags(text)))
    .join('');
}

/** The same text as after `parseMarkup`, without the format. Accepts many lines at once. */
export function removeMarkup(markup: string): string {
  return replaceTags(markup, (bracket, rest) =>
    bracket === '<' ? '' : unescapeBracket(bracket) + rest,
  );
}

function escapeTags(text: string): string {
  return replaceTags(
    text,
    (bracket, rest) => (bracket === '<' ? '&lt;' : bracket.replace('&', '&amp;')) + rest,
  );
}

function unescapeBracket(escapedBracket: string): string {
  return escapedBracket.toLowerCase() === '&lt;' ? '<' : escapedBracket.replace(/amp;/i, '');
}

function replaceTags(text: string, replace: (bracket: string, rest: string) => string): string {
  return mayHaveTags(text)
    ? text.replace(tagPattern, (_tag, bracket: string, rest: string) => replace(bracket, rest))
    : text;
}

function findTags(text: string): Iterable<RegExpExecArray> {
  return mayHaveTags(text) ? text.matchAll(tagPattern) : [];
}

/** Most texts have no tags, and this is much faster than looking for them. */
function mayHaveTags(text: string): boolean {
  return text.includes('>') && (text.includes('<') || text.includes('&'));
}
