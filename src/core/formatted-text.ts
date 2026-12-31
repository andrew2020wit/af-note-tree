/** A range of nodes or characters: `start` is included, `end` is not. */
export interface Range {
  readonly start: number;
  readonly end: number;
}

/** A part of a text that leads to another note of the same book. */
export interface NoteLink extends Range {
  readonly noteId: string;
}

/** Text without any markup, which parts of it are bold, and which ones are links. */
export interface FormattedText {
  readonly text: string;
  /**
   * In the order of the text, not empty, with other text between them. Absent when nothing is bold.
   */
  readonly boldRanges?: readonly Range[];
  /**
   * In the order of the text and not empty. Links to different notes may touch each other. Absent
   * when there are none.
   */
  readonly links?: readonly NoteLink[];
}

export interface FormattedSegment {
  readonly text: string;
  readonly isBold: boolean;
  /** The note that the text leads to. Segments of one link follow each other. */
  readonly noteId: string | null;
}

/**
 * The ranges must be in the order of the text, and links must not cover each other. What is outside
 * the text is cut off.
 */
export function createFormattedText(
  text: string,
  boldRanges: readonly Range[],
  links: readonly NoteLink[] = [],
): FormattedText {
  const validRanges = joinRanges(boldRanges, text.length, () => true);
  const validLinks = joinRanges(
    links,
    text.length,
    (previousLink, link) => previousLink.noteId === link.noteId,
  );

  return {
    text,
    ...(validRanges.length === 0 ? null : { boldRanges: validRanges }),
    ...(validLinks.length === 0 ? null : { links: validLinks }),
  };
}

/** Cuts the ranges to the length of the text, and joins those that touch each other. */
function joinRanges<Item extends Range>(
  ranges: readonly Item[],
  length: number,
  canJoin: (previousRange: Item, range: Item) => boolean,
): Item[] {
  const validRanges: Item[] = [];

  for (const range of ranges) {
    const start = Math.max(range.start, 0);
    const end = Math.min(range.end, length);
    const previousRange = validRanges.at(-1);

    if (start >= end) {
      continue;
    }

    if (previousRange && start <= previousRange.end && canJoin(previousRange, range)) {
      validRanges[validRanges.length - 1] = {
        ...previousRange,
        end: Math.max(previousRange.end, end),
      };
    } else {
      validRanges.push({ ...range, start, end });
    }
  }

  return validRanges;
}

function shiftRanges<Item extends Range>(ranges: readonly Item[], offset: number): Item[] {
  return ranges.map((range) => ({
    ...range,
    start: range.start + offset,
    end: range.end + offset,
  }));
}

/** Text with the same format everywhere. */
export function createUniformText(text: string, isBold: boolean): FormattedText {
  return createFormattedText(text, isBold ? [{ start: 0, end: text.length }] : []);
}

/** Text that is typed or pasted without a format of its own instead of the range. */
export function createInsertedText(
  formattedText: FormattedText,
  range: Range,
  text: string,
  isBold: boolean,
): FormattedText {
  const link = findLinkAround(formattedText, range);

  return link
    ? setLink(createUniformText(text, isBold), { start: 0, end: text.length }, link.noteId)
    : createUniformText(text, isBold);
}

export function sliceText(
  { text, boldRanges = [], links = [] }: FormattedText,
  start: number,
  end = text.length,
): FormattedText {
  return createFormattedText(
    text.slice(start, end),
    shiftRanges(boldRanges, -start),
    shiftRanges(links, -start),
  );
}

export function joinTexts(...parts: readonly FormattedText[]): FormattedText {
  const boldRanges: Range[] = [];
  const links: NoteLink[] = [];
  let text = '';

  for (const part of parts) {
    boldRanges.push(...shiftRanges(part.boldRanges ?? [], text.length));
    links.push(...shiftRanges(part.links ?? [], text.length));
    text += part.text;
  }

  return createFormattedText(text, boldRanges, links);
}

export function replaceRange(
  formattedText: FormattedText,
  { start, end }: Range,
  replacement: FormattedText,
): FormattedText {
  return joinTexts(sliceText(formattedText, 0, start), replacement, sliceText(formattedText, end));
}

export function trimText(formattedText: FormattedText): FormattedText {
  const { text } = formattedText;
  const start = text.length - text.trimStart().length;

  return sliceText(formattedText, start, start + text.trim().length);
}

/** Whether every character of the range is bold. */
export function isRangeBold({ boldRanges = [] }: FormattedText, { start, end }: Range): boolean {
  return boldRanges.some((boldRange) => boldRange.start <= start && boldRange.end >= end);
}

export function setRangeBold(
  formattedText: FormattedText,
  range: Range,
  isBold: boolean,
): FormattedText {
  const { text, links } = sliceText(formattedText, range.start, range.end);
  const boldRanges = isBold ? [{ start: 0, end: text.length }] : [];

  return replaceRange(formattedText, range, createFormattedText(text, boldRanges, links));
}

/** Whether text typed at the offset is bold: like the character before it, or like the first one. */
export function isBoldAtCursor(formattedText: FormattedText, offset: number): boolean {
  const start = Math.max(offset - 1, 0);

  return isRangeBold(formattedText, { start, end: start + 1 });
}

/** Makes the range one link instead of those that are there. */
export function setLink(formattedText: FormattedText, range: Range, noteId: string): FormattedText {
  const { text, boldRanges = [] } = sliceText(formattedText, range.start, range.end);

  return replaceRange(
    formattedText,
    range,
    createFormattedText(text, boldRanges, [{ start: 0, end: text.length, noteId }]),
  );
}

/** Links that have at least one character in the range. */
export function findLinksInRange(
  { links = [] }: FormattedText,
  { start, end }: Range,
): readonly NoteLink[] {
  return links.filter((link) => link.start < end && link.end > start);
}

/** The link that has the offset inside it, or the one that touches it. */
export function findLinkAtOffset(
  { links = [] }: FormattedText,
  offset: number,
): NoteLink | undefined {
  return (
    links.find((link) => link.start < offset && link.end > offset) ??
    links.find((link) => link.start <= offset && link.end >= offset)
  );
}

/** The link that has characters on both sides of the range. */
function findLinkAround(
  { links = [] }: FormattedText,
  { start, end }: Range,
): NoteLink | undefined {
  return links.find((link) => link.start < start && link.end > end);
}

/** Parts of the text with the same format. The time grows linearly with the number of ranges. */
export function splitIntoSegments({
  text,
  boldRanges = [],
  links = [],
}: FormattedText): FormattedSegment[] {
  const segments: FormattedSegment[] = [];
  let boldIndex = 0;
  let linkIndex = 0;
  let position = 0;

  while (position < text.length) {
    const boldRange = boldRanges[boldIndex];
    const link = links[linkIndex];
    const end = Math.min(
      findNextBoundary(boldRange, position),
      findNextBoundary(link, position),
      text.length,
    );
    segments.push({
      text: text.slice(position, end),
      isBold: boldRange !== undefined && boldRange.start <= position,
      noteId: link && link.start <= position ? link.noteId : null,
    });

    if (boldRange?.end === end) {
      boldIndex++;
    }

    if (link?.end === end) {
      linkIndex++;
    }

    position = end;
  }

  return segments;
}

function findNextBoundary(range: Range | undefined, position: number): number {
  if (!range) {
    return Infinity;
  }

  return range.start > position ? range.start : range.end;
}
