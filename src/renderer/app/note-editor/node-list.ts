import {
  findElementIndexAt,
  findLineIndexAt,
  findPlaceInLine,
  getVisibleLines,
  type TextPlace,
} from './text-geometry';

/** A place for the cursor in the note. */
export interface NotePlace extends TextPlace {
  nodeIndex: number;
}

/**
 * Finds nodes on the page. Expects one child element for each node, with its text inside.
 * Hidden nodes have their elements too, but those have no size and no place.
 */
export class NodeList {
  private readonly element: HTMLElement;

  constructor(element: HTMLElement) {
    this.element = element;
  }

  getTextElement(nodeIndex: number): HTMLElement {
    const textElement = this.element.children[nodeIndex]?.querySelector<HTMLElement>('.text');

    if (!textElement) {
      throw new RangeError(`There is no node with index ${nodeIndex} on the page`);
    }

    return textElement;
  }

  /** Index of the node that has the element inside its text, or `-1`. */
  findNodeIndexOf(element: Element): number {
    const textElement = element.closest('.text');

    return [...this.element.children].findIndex(
      (nodeElement) => textElement !== null && nodeElement.contains(textElement),
    );
  }

  isHidden(nodeIndex: number): boolean {
    return this.getNodeElements(nodeIndex + 1)[nodeIndex]?.hidden !== false;
  }

  /** Elements that have to be shown or hidden to leave only these nodes visible. */
  findVisibilityChanges(visibleNodeIndexes: ReadonlySet<number>, nodeCount: number): HTMLElement[] {
    return this.getNodeElements(nodeCount).filter(
      (nodeElement, i) => nodeElement.hidden === visibleNodeIndexes.has(i),
    );
  }

  /** The visible node at the given height, or the closest one. */
  findNodeIndexAt(y: number, nodeCount: number): number {
    const nodeElements = this.getNodeElements(nodeCount);
    const visibleElements = nodeElements.filter((nodeElement) => !nodeElement.hidden);
    const visibleElement = visibleElements[findElementIndexAt(visibleElements, y)];

    return visibleElement ? nodeElements.indexOf(visibleElement) : 0;
  }

  /** Index of the visible node below the closest space between nodes, or the node count. */
  findNodeIndexBelow(y: number, nodeCount: number): number {
    const nodeElements = this.getNodeElements(nodeCount);
    const nodeIndex = this.findNodeIndexAt(y, nodeCount);
    const { top, bottom } = nodeElements[nodeIndex]!.getBoundingClientRect();

    if (y < (top + bottom) / 2) {
      return nodeIndex;
    }

    const nextIndex = nodeElements.findIndex((element, i) => i > nodeIndex && !element.hidden);

    return nextIndex === -1 ? nodeCount : nextIndex;
  }

  /** Distance from the top of the list to the space above the node. */
  getTopOfNode(nodeIndex: number, nodeCount: number): number {
    const elementAbove = this.getNodeElements(nodeIndex).findLast((element) => !element.hidden);

    if (elementAbove) {
      return elementAbove.offsetTop + elementAbove.offsetHeight;
    }

    return this.getNodeElements(nodeCount)[nodeIndex]?.offsetTop ?? 0;
  }

  /** The place that is the closest to the point. The point can be outside the window. */
  findPlace(x: number, y: number, nodeCount: number): NotePlace {
    const nodeIndex = this.findNodeIndexAt(y, nodeCount);
    const textElement = this.getTextElement(nodeIndex);
    const lines = getVisibleLines(textElement);
    const line = lines[findLineIndexAt(lines, y)];

    return {
      nodeIndex,
      ...(line ? findPlaceInLine(textElement, line, x) : { offset: 0, isAtLineEnd: false }),
    };
  }

  /** The list also has the cursor after the nodes. */
  private getNodeElements(nodeCount: number): HTMLElement[] {
    return ([...this.element.children] as HTMLElement[]).slice(0, nodeCount);
  }
}
