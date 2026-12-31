/** A place inside one of the text nodes that the text of an element consists of. */
export interface TextPosition {
  textNode: Text;
  offset: number;
}

export interface TextNodeRange {
  textNode: Text;
  start: number;
  end: number;
}

export function findTextLength(element: HTMLElement): number {
  return element.textContent.length;
}

/**
 * The places with this offset in the text of the element: two of them where the format changes, at the
 * end of one text node and at the start of the next one. There are none in an empty element.
 */
export function findTextPositions(element: HTMLElement, offset: number): TextPosition[] {
  return splitRange(element, offset, offset).map(({ textNode, start }) => ({
    textNode,
    offset: start,
  }));
}

export function findTextPosition(element: HTMLElement, offset: number): TextPosition | null {
  return findTextPositions(element, offset)[0] ?? null;
}

/** Parts of the range in each text node. An empty range has a part in every node that it touches. */
export function splitRange(element: HTMLElement, start: number, end: number): TextNodeRange[] {
  const treeWalker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const ranges: TextNodeRange[] = [];
  let position = 0;

  while (treeWalker.nextNode() && position <= end) {
    const textNode = treeWalker.currentNode as Text;
    const partStart = Math.max(start - position, 0);
    const partEnd = Math.min(end - position, textNode.length);

    if (partStart < partEnd || (start === end && partStart === partEnd)) {
      ranges.push({ textNode, start: partStart, end: partEnd });
    }

    position += textNode.length;
  }

  return ranges;
}
