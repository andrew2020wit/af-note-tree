import {
  activateNode,
  type EditorCommand,
  type EditorState,
  getActiveNode,
  type Range,
  selectNodes,
  selectText,
} from '../../../core';
import { findScrollStep } from '../dragging/edge-scrolling';
import type { NotePlace } from './node-list';
import { findWord, type TextPlace } from './text-geometry';

/** What the mouse needs from the editor. */
export interface MouseSelectionTarget {
  getState(): EditorState;
  getScrollArea(): HTMLElement;
  findPlace(x: number, y: number): NotePlace;
  /** Distance from the top of the window to the node. */
  getNodeTop(nodeIndex: number): number;
  run(command: EditorCommand, place?: Partial<TextPlace>): void;
}

interface Drag {
  /** What is selected at the place where the button was pressed. */
  anchorRange: Range;
  /** A double click selects by words, a triple click selects the whole text. */
  clickCount: number;
  /** Leaving an empty node removes it, and the text moves away from under the pointer. */
  textShift: number;
  x: number;
  y: number;
}

/** Places the cursor and selects with the mouse. The browser would select across nodes. */
export class MouseSelection {
  private readonly target: MouseSelectionTarget;
  private drag: Drag | null = null;
  private animationFrameId = 0;

  constructor(target: MouseSelectionTarget) {
    this.target = target;
  }

  get isActive(): boolean {
    return this.drag !== null;
  }

  start({ clientX, clientY, detail, shiftKey }: MouseEvent): void {
    const place = this.target.findPlace(clientX, clientY);
    const { nodeIndex, offset, isAtLineEnd } = place;
    const state = this.target.getState();
    const drag: Drag = {
      anchorRange: { start: offset, end: offset },
      clickCount: detail,
      textShift: 0,
      x: clientX,
      y: clientY,
    };
    this.drag = drag;

    if (shiftKey) {
      const anchorOffset = state.selection.kind === 'text' ? state.selection.anchorOffset : 0;
      drag.anchorRange = { start: anchorOffset, end: anchorOffset };
      drag.clickCount = 1;
      this.extendTo(place);

      return;
    }

    const previousTop = this.target.getNodeTop(nodeIndex);
    this.target.run((currentState) => activateNode(currentState, nodeIndex, offset), {
      isAtLineEnd,
    });
    drag.textShift = this.target.getNodeTop(this.target.getState().activeNodeIndex) - previousTop;

    if (detail > 1) {
      const { start, end } = this.findUnit(offset);
      drag.anchorRange = { start, end };
      this.target.run((currentState) => selectText(currentState, start, end));
    }
  }

  move({ clientX, clientY, buttons }: MouseEvent): void {
    if (!this.drag) {
      return;
    }

    if ((buttons & 1) === 0) {
      this.finish();
      return;
    }

    if (clientX === this.drag.x && clientY === this.drag.y) {
      return;
    }

    this.drag.x = clientX;
    this.drag.y = clientY;
    this.extend();
    this.scrollAtEdge();
  }

  finish(): void {
    this.drag = null;
    cancelAnimationFrame(this.animationFrameId);
    this.animationFrameId = 0;
  }

  private extend(): void {
    if (this.drag) {
      const { x, y, textShift } = this.drag;
      this.extendTo(this.target.findPlace(x, y + textShift));
    }
  }

  /** Text inside the active node, whole nodes outside it. */
  private extendTo({ nodeIndex, offset, isAtLineEnd }: NotePlace): void {
    const { activeNodeIndex, selection } = this.target.getState();

    if (!this.drag) {
      return;
    }

    if (nodeIndex !== activeNodeIndex) {
      if (selection.kind === 'text' || selection.focusNodeIndex !== nodeIndex) {
        this.target.run((state) => selectNodes(state, nodeIndex));
      }

      return;
    }

    const { anchorRange } = this.drag;
    const unit = this.findUnit(offset);
    const isBackward = unit.start < anchorRange.start;
    const anchorOffset = isBackward ? anchorRange.end : anchorRange.start;
    const focusOffset = isBackward ? unit.start : Math.max(unit.end, anchorRange.end);
    this.target.run((state) => selectText(state, anchorOffset, focusOffset), { isAtLineEnd });
  }

  private findUnit(offset: number): Range {
    const { text } = getActiveNode(this.target.getState());
    const clickCount = this.drag?.clickCount ?? 1;

    if (clickCount === 1) {
      return { start: offset, end: offset };
    }

    return clickCount === 2 ? findWord(text, offset) : { start: 0, end: text.length };
  }

  /** Keeps scrolling while the pointer stays at the edge of the text or outside it. */
  private scrollAtEdge(): void {
    if (!this.drag || this.animationFrameId !== 0) {
      return;
    }

    const scrollArea = this.target.getScrollArea();
    const step = findScrollStep(scrollArea, this.drag.y);

    if (step === 0) {
      return;
    }

    this.animationFrameId = requestAnimationFrame(() => {
      this.animationFrameId = 0;
      scrollArea.scrollTop += step;
      this.extend();
      this.scrollAtEdge();
    });
  }
}
