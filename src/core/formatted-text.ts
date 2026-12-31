/** A range of nodes or characters: `start` is included, `end` is not. */
export interface Range {
  readonly start: number;
  readonly end: number;
}

/** Text without any markup, and which parts of it are bold. */
export interface FormattedText {
  readonly text: string;
  /**
   * In the order of the text, not empty, with other text between them. Absent when nothing is bold.
   */
  readonly boldRanges?: readonly Range[];
}

export interface FormattedSegment {
  readonly text: string;
  readonly isBold: boolean;
}

/** The ranges must be in the order of the text. What is outside the text is cut off. */
export function createFormattedText(text: string, boldRanges: readonly Range[]): FormattedText {
  const validRanges: Range[] = [];

  for (const boldRange of boldRanges) {
    const start = Math.max(boldRange.start, 0);
    const end = Math.min(boldRange.end, text.length);
    const previousRange = validRanges.at(-1);

    if (start >= end) {
      continue;
    }

    if (previousRange && start <= previousRange.end) {
      validRanges[validRanges.length - 1] = {
        start: previousRange.start,
        end: Math.max(previousRange.end, end),
      };
    } else {
      validRanges.push({ start, end });
    }
  }

  return validRanges.length === 0 ? { text } : { text, boldRanges: validRanges };
}

/** Text with the same format everywhere. */
export function createUniformText(text: string, isBold: boolean): FormattedText {
  return createFormattedText(text, isBold ? [{ start: 0, end: text.length }] : []);
}

export function sliceText(
  { text, boldRanges = [] }: FormattedText,
  start: number,
  end = text.length,
): FormattedText {
  return createFormattedText(
    text.slice(start, end),
    boldRanges.map((boldRange) => ({ start: boldRange.start - start, end: boldRange.end - start })),
  );
}

export function joinTexts(...parts: readonly FormattedText[]): FormattedText {
  const boldRanges: Range[] = [];
  let text = '';

  for (const part of parts) {
    const { length } = text;
    boldRanges.push(
      ...(part.boldRanges ?? []).map(({ start, end }) => ({
        start: start + length,
        end: end + length,
      })),
    );
    text += part.text;
  }

  return createFormattedText(text, boldRanges);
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
  const { text } = formattedText;

  return replaceRange(
    formattedText,
    range,
    createUniformText(text.slice(range.start, range.end), isBold),
  );
}

/** Whether text typed at the offset is bold: like the character before it, or like the first one. */
export function isBoldAtCursor(formattedText: FormattedText, offset: number): boolean {
  const start = Math.max(offset - 1, 0);

  return isRangeBold(formattedText, { start, end: start + 1 });
}

/** Parts of the text with the same format. */
export function splitIntoSegments({ text, boldRanges = [] }: FormattedText): FormattedSegment[] {
  const segments: FormattedSegment[] = [];
  let position = 0;

  for (const { start, end } of boldRanges) {
    segments.push(
      { text: text.slice(position, start), isBold: false },
      { text: text.slice(start, end), isBold: true },
    );
    position = end;
  }

  segments.push({ text: text.slice(position), isBold: false });

  return segments.filter((segment) => segment.text !== '');
}
