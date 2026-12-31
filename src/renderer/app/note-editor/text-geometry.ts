import { findTextLength, findTextPositions, splitRange } from './text-position';

/** A line on the screen. Long text of a node wraps into several of them. */
export interface VisibleLine {
  /** Offset of the first character. */
  start: number;
  /** Offset after the last character. */
  end: number;
  /** `false` when the text continues on the next line. */
  isLast: boolean;
  /** In the coordinates of the window. */
  top: number;
  bottom: number;
}

/** A place for the cursor in the text of a node. */
export interface TextPlace {
  offset: number;
  /**
   * Where a line wraps, one offset has two places: after the last character of the line and
   * before the first one of the next line. This is `true` for the former.
   */
  isAtLineEnd: boolean;
}

/** In the coordinates of the window. The height is the one of the font. */
export interface CursorRect {
  left: number;
  top: number;
  bottom: number;
}

/** Lines of wrapped text do not touch each other. In pixels. */
const lineGap = 2;

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const wordSegmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

export function getCursorRect(
  textElement: HTMLElement,
  { offset, isAtLineEnd }: TextPlace,
): CursorRect {
  const elementRect = textElement.getBoundingClientRect();
  const positions = findTextPositions(textElement, offset);
  // At a place where the line wraps there are two rectangles, one for each line. They may belong to
  // different text nodes when the format changes there.
  const rects = positions.flatMap((position) =>
    getRangeRects(position.textNode, position.offset, position.offset),
  );
  const cursorRect =
    positions.length === 0
      ? textElement.firstElementChild?.getBoundingClientRect()
      : rects.at(isAtLineEnd ? 0 : -1);
  const { left, top, bottom } = cursorRect ?? elementRect;

  // Spaces at the end of a wrapped line continue outside the element.
  return { left: Math.min(left, elementRect.right), top, bottom };
}

/** Whether the point is on the characters of the range. */
export function isOnText(
  textElement: HTMLElement,
  { start, end }: Pick<VisibleLine, 'start' | 'end'>,
  x: number,
  y: number,
): boolean {
  return getTextRects(textElement, start, end).some(
    ({ left, right, top, bottom }) =>
      x >= left && x <= right && y >= top - lineGap && y <= bottom + lineGap,
  );
}

/** Whether the rectangle, given in the coordinates of the window, has any text of the node in it. */
export function isTextWithin(textElement: HTMLElement, rect: DOMRect): boolean {
  return getTextRects(textElement, 0, findTextLength(textElement)).some(
    ({ left, right, top, bottom }) =>
      right > rect.left + 1 &&
      left < rect.right &&
      bottom > rect.top + lineGap &&
      top < rect.bottom - lineGap,
  );
}

/** Always returns at least one line. */
export function getVisibleLines(textElement: HTMLElement): VisibleLine[] {
  const length = findTextLength(textElement);

  if (length === 0) {
    const { top, bottom } = textElement.getBoundingClientRect();

    return [{ start: 0, end: 0, isLast: true, top, bottom }];
  }

  const lines: VisibleLine[] = [];
  let start = 0;

  while (start < length) {
    const { top, bottom } =
      getCharacterRect(textElement, start) ?? textElement.getBoundingClientRect();
    const end = findLineEnd(textElement, start, length, top);
    lines.push({ start, end, isLast: end === length, top, bottom });
    start = end;
  }

  return lines;
}

/** The line with the cursor. */
export function findLineIndex(
  lines: readonly VisibleLine[],
  { offset, isAtLineEnd }: TextPlace,
): number {
  const lineIndex = lines.findIndex(({ end }) => (isAtLineEnd ? end >= offset : end > offset));

  return lineIndex === -1 ? lines.length - 1 : lineIndex;
}

/** The line at the given height, or the closest one. */
export function findLineIndexAt(lines: readonly VisibleLine[], y: number): number {
  const lineIndex = lines.findIndex(({ bottom }) => y < bottom);

  return lineIndex === -1 ? lines.length - 1 : lineIndex;
}

/** The place in the line that is the closest to the given horizontal position. */
export function findPlaceInLine(
  textElement: HTMLElement,
  { start, end, isLast }: VisibleLine,
  x: number,
): TextPlace {
  const lineText = textElement.textContent.slice(start, end);
  const lineEndPlace = getLineEnd(textElement, { start, end, isLast });
  let closestPlace = lineEndPlace;
  let smallestDistance = Math.abs(getCursorRect(textElement, lineEndPlace).left - x);

  for (const { index } of graphemeSegmenter.segment(lineText)) {
    const place = { offset: start + index, isAtLineEnd: false };

    if (place.offset < lineEndPlace.offset) {
      const distance = Math.abs(getCursorRect(textElement, place).left - x);

      if (distance < smallestDistance) {
        closestPlace = place;
        smallestDistance = distance;
      }
    }
  }

  return closestPlace;
}

/** The last place in the line. The space where the line wraps stays to the right of it. */
export function getLineEnd(
  textElement: HTMLElement,
  { start, end, isLast }: Pick<VisibleLine, 'start' | 'end' | 'isLast'>,
): TextPlace {
  if (isLast) {
    return { offset: end, isAtLineEnd: false };
  }

  const isSpaceAtEnd = end - start > 1 && /\s/.test(textElement.textContent.charAt(end - 1));

  return isSpaceAtEnd
    ? { offset: end - 1, isAtLineEnd: false }
    : { offset: end, isAtLineEnd: true };
}

/** Index of the element at the given height, or of the closest one. They go from top down. */
export function findElementIndexAt(elements: readonly Element[], y: number): number {
  let firstIndex = 0;
  let lastIndex = elements.length - 1;

  while (firstIndex < lastIndex) {
    const middleIndex = Math.floor((firstIndex + lastIndex) / 2);

    if ((elements[middleIndex]?.getBoundingClientRect().bottom ?? 0) > y) {
      lastIndex = middleIndex;
    } else {
      firstIndex = middleIndex + 1;
    }
  }

  return firstIndex;
}

/** The word at the offset, or the spaces or punctuation between words. */
export function findWord(text: string, offset: number): { start: number; end: number } {
  const segment = wordSegmenter.segment(text).containing(Math.min(offset, text.length - 1));

  return segment
    ? { start: segment.index, end: segment.index + segment.segment.length }
    : { start: 0, end: 0 };
}

/** Binary search for the first character that is lower on the screen. */
function findLineEnd(
  textElement: HTMLElement,
  lineStart: number,
  textLength: number,
  lineTop: number,
): number {
  let lastOnLine = lineStart;
  let firstBelow = textLength;

  while (firstBelow - lastOnLine > 1) {
    const middle = Math.floor((lastOnLine + firstBelow) / 2);
    const top = getCharacterRect(textElement, middle)?.top ?? lineTop;

    if (top > lineTop + 1) {
      firstBelow = middle;
    } else {
      lastOnLine = middle;
    }
  }

  return firstBelow;
}

function getCharacterRect(textElement: HTMLElement, offset: number): DOMRect | undefined {
  return getTextRects(textElement, offset, offset + 1).at(-1);
}

function getTextRects(textElement: HTMLElement, start: number, end: number): DOMRect[] {
  return splitRange(textElement, start, end).flatMap((part) =>
    getRangeRects(part.textNode, part.start, part.end),
  );
}

function getRangeRects(textNode: Text, start: number, end: number): DOMRect[] {
  const range = document.createRange();
  range.setStart(textNode, start);
  range.setEnd(textNode, end);

  return [...range.getClientRects()];
}
