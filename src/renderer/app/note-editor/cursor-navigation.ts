import {
  activateNode,
  type EditorState,
  extendNodeSelectionDown,
  extendNodeSelectionUp,
  findNextVisibleNodeIndex,
  findPreviousVisibleNodeIndex,
  selectNodes,
  selectText,
} from '../../../core';
import type { VisibilityCommand } from './editor-shortcuts';
import type { NodeList, NotePlace } from './node-list';
import {
  findLineIndex,
  findPlaceInLine,
  getCursorRect,
  getLineEnd,
  getVisibleLines,
  type TextPlace,
} from './text-geometry';

/** What the state of the editor does not know about the cursor. */
export interface CursorDetails {
  isAtLineEnd: boolean;
  /** Up and Down keep this horizontal position, even across short lines. */
  x: number | null;
}

/** What the keys that move the cursor need from the editor. */
export interface CursorNavigationTarget {
  getState(): EditorState;
  isFocusModeOn(): boolean;
  getNodeList(): NodeList;
  getScrollArea(): HTMLElement;
  /** Of the cursor. */
  getPlace(): TextPlace;
  /** `null` when the last action was not a movement up or down. */
  getKeptX(): number | null;
  /** The cursor, or the end of the node selection that the user moves. */
  getMovingEndRect(): { top: number; bottom: number };
  run(command: VisibilityCommand, details?: CursorDetails): void;
}

type Direction = -1 | 1;

/** Text that stays in the window after Page Up and Page Down, at each edge. */
const pageOverlap = 48;

/** Moves the cursor by lines on the screen, which only the page knows. */
export class CursorNavigation {
  private readonly target: CursorNavigationTarget;

  constructor(target: CursorNavigationTarget) {
    this.target = target;
  }

  /** Returns `false` when the keys have another meaning. */
  handleShortcut(shortcut: string): boolean {
    const isExtending = shortcut.includes('Shift+');

    switch (shortcut) {
      case 'PageUp':
      case 'Shift+PageUp':
        this.moveByPage(-1, isExtending);
        return true;
      case 'PageDown':
      case 'Shift+PageDown':
        this.moveByPage(1, isExtending);
        return true;
    }

    // With whole nodes selected the other keys are commands of the core.
    if (this.target.getState().selection.kind === 'nodes') {
      return false;
    }

    switch (shortcut) {
      case 'ArrowUp':
      case 'Shift+ArrowUp':
        this.moveByLine(-1, isExtending);
        return true;
      case 'ArrowDown':
      case 'Shift+ArrowDown':
        this.moveByLine(1, isExtending);
        return true;
      case 'Home':
      case 'Shift+Home':
        this.moveToLineEdge(-1, isExtending);
        return true;
      case 'End':
      case 'Shift+End':
        this.moveToLineEdge(1, isExtending);
        return true;
      case 'Ctrl+Shift+Home':
        this.extendToNoteEdge(-1);
        return true;
      case 'Ctrl+Shift+End':
        this.extendToNoteEdge(1);
        return true;
      default:
        return false;
    }
  }

  private moveByLine(direction: Direction, isExtending: boolean): void {
    const { nodes, activeNodeIndex } = this.target.getState();
    const x = this.getHorizontalPosition();
    const textElement = this.getActiveTextElement();
    const lines = getVisibleLines(textElement);
    const nextLine = lines[findLineIndex(lines, this.target.getPlace()) + direction];

    if (nextLine) {
      const place = findPlaceInLine(textElement, nextLine, x);
      this.moveTo({ nodeIndex: activeNodeIndex, ...place }, x, isExtending);

      return;
    }

    const findNextNodeIndex =
      direction === -1 ? findPreviousVisibleNodeIndex : findNextVisibleNodeIndex;
    const nextNodeIndex = findNextNodeIndex(nodes, activeNodeIndex, this.target.isFocusModeOn());

    if (nextNodeIndex === null) {
      if (isExtending) {
        this.extendTo(this.getTextEdge(activeNodeIndex, direction), x);
      }

      return;
    }

    if (isExtending) {
      this.target.run(direction === -1 ? extendNodeSelectionUp : extendNodeSelectionDown);

      return;
    }

    const nextTextElement = this.target.getNodeList().getTextElement(nextNodeIndex);
    const closestLine = getVisibleLines(nextTextElement).at(direction === -1 ? -1 : 0);

    if (closestLine) {
      const place = findPlaceInLine(nextTextElement, closestLine, x);
      this.moveTo({ nodeIndex: nextNodeIndex, ...place }, x, false);
    }
  }

  private moveByPage(direction: Direction, isExtending: boolean): void {
    const scrollArea = this.target.getScrollArea();
    const x = this.getHorizontalPosition();
    const { top, bottom } = this.target.getMovingEndRect();
    const distance = direction * Math.max(scrollArea.clientHeight - 2 * pageOverlap, bottom - top);
    const nodeCount = this.target.getState().nodes.length;
    const place = this.target.getNodeList().findPlace(x, (top + bottom) / 2 + distance, nodeCount);

    // The cursor stays at the same height in the window.
    scrollArea.scrollTop += distance;
    this.moveTo(place, x, isExtending);
  }

  private moveToLineEdge(direction: Direction, isExtending: boolean): void {
    const { activeNodeIndex } = this.target.getState();
    const textElement = this.getActiveTextElement();
    const lines = getVisibleLines(textElement);
    const line = lines[findLineIndex(lines, this.target.getPlace())];

    if (line) {
      const place =
        direction === -1
          ? { offset: line.start, isAtLineEnd: false }
          : getLineEnd(textElement, line);
      this.moveTo({ nodeIndex: activeNodeIndex, ...place }, null, isExtending);
    }
  }

  private extendToNoteEdge(direction: Direction): void {
    const { nodes } = this.target.getState();
    this.extendTo(this.getTextEdge(direction === -1 ? 0 : nodes.length - 1, direction), null);
  }

  private moveTo(place: NotePlace, x: number | null, isExtending: boolean): void {
    if (isExtending) {
      this.extendTo(place, x);
    } else {
      const { nodeIndex, offset, isAtLineEnd } = place;
      this.target.run((state) => activateNode(state, nodeIndex, offset), { isAtLineEnd, x });
    }
  }

  /** Selects text inside the active node, and whole nodes when the place is outside it. */
  private extendTo({ nodeIndex, offset, isAtLineEnd }: NotePlace, x: number | null): void {
    const { activeNodeIndex, selection } = this.target.getState();

    if (selection.kind === 'text' && nodeIndex === activeNodeIndex) {
      this.target.run((state) => selectText(state, selection.anchorOffset, offset), {
        isAtLineEnd,
        x,
      });
    } else {
      this.target.run((state) => selectNodes(state, nodeIndex));
    }
  }

  private getTextEdge(nodeIndex: number, direction: Direction): NotePlace {
    const text = this.target.getState().nodes[nodeIndex]?.text ?? '';

    return { nodeIndex, offset: direction === -1 ? 0 : text.length, isAtLineEnd: false };
  }

  private getHorizontalPosition(): number {
    return (
      this.target.getKeptX() ??
      getCursorRect(this.getActiveTextElement(), this.target.getPlace()).left
    );
  }

  private getActiveTextElement(): HTMLElement {
    return this.target.getNodeList().getTextElement(this.target.getState().activeNodeIndex);
  }
}
