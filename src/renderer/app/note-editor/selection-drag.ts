import {
  type EditorCommand,
  type EditorState,
  findNodePlace,
  getSelectedNodeRange,
  moveSelectedNodes,
  moveSelectedText,
  type NodePlace,
} from '../../../core';
import { captureDragKeys } from '../dragging/drag-keys';
import { findScrollStep } from '../dragging/edge-scrolling';
import type { NotePlace } from './node-list';

/** Where the selection would land. The user must see it before releasing the button. */
export type DropPlace = { kind: 'text'; place: NotePlace } | { kind: 'nodes'; place: NodePlace };

/** What the drag needs from the editor. */
export interface SelectionDragTarget {
  getState(): EditorState;
  getScrollArea(): HTMLElement;
  /** Whether the point is on the selected text or on the selected nodes. */
  isOnSelection(event: MouseEvent): boolean;
  findPlace(x: number, y: number): NotePlace;
  /** Index of the node below the space between nodes that is the closest to the point. */
  findNodeIndexBelow(y: number): number;
  /** Indent of a child, in pixels. */
  getIndent(): number;
  isFocusModeOn(): boolean;
  /** Called with `null` when there is no place under the pointer, and at the end. */
  showDropPlace(dropPlace: DropPlace | null): void;
  run(command: EditorCommand): void;
  /** The button was released without moving, so it was an ordinary click. */
  click(event: MouseEvent): void;
}

interface Drag {
  /** The selection must not change until the end. */
  state: EditorState;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** The pointer has moved far enough. Until then it may still be a click. */
  isActive: boolean;
}

const startDistance = 5;

/** Moves the selected text or the selected nodes with the mouse. */
export class SelectionDrag {
  private readonly target: SelectionDragTarget;
  private drag: Drag | null = null;
  private dropPlace: DropPlace | null = null;
  private animationFrameId = 0;
  private releaseKeys: (() => void) | null = null;
  private readonly handleWindowBlur = (): void => this.cancel();

  constructor(target: SelectionDragTarget) {
    this.target = target;
  }

  get isActive(): boolean {
    return this.drag?.isActive ?? false;
  }

  /** Returns `false` when the button was not pressed on the selection. */
  start(event: MouseEvent): boolean {
    const { clientX: x, clientY: y, detail, shiftKey } = event;

    // A double or a triple click selects again, and Shift extends the selection.
    if (detail > 1 || shiftKey || !this.target.isOnSelection(event)) {
      return false;
    }

    this.drag = { state: this.target.getState(), startX: x, startY: y, x, y, isActive: false };

    return true;
  }

  move({ clientX: x, clientY: y, buttons }: MouseEvent): void {
    const { drag } = this;

    if (!drag) {
      return;
    }

    if ((buttons & 1) === 0) {
      this.cancel();
      return;
    }

    drag.x = x;
    drag.y = y;

    if (!drag.isActive && Math.hypot(x - drag.startX, y - drag.startY) >= startDistance) {
      drag.isActive = true;
      this.releaseKeys = captureDragKeys(() => this.cancel());
      window.addEventListener('blur', this.handleWindowBlur);
      this.continue();
    }
  }

  finish(event: MouseEvent): void {
    const { drag } = this;

    if (!drag) {
      return;
    }

    if (!drag.isActive) {
      this.cancel();
      this.target.click(event);
      return;
    }

    drag.x = event.clientX;
    drag.y = event.clientY;
    this.updateDropPlace();
    const { dropPlace } = this;

    // The drag is still active meanwhile: the text must not scroll away from the pointer.
    if (dropPlace?.kind === 'text') {
      const { nodeIndex, offset } = dropPlace.place;
      this.target.run((state) => moveSelectedText(state, nodeIndex, offset));
    } else if (dropPlace) {
      const isFocusModeOn = this.target.isFocusModeOn();
      this.target.run((state) => moveSelectedNodes(state, dropPlace.place, isFocusModeOn));
    }

    this.cancel();
  }

  cancel(): void {
    cancelAnimationFrame(this.animationFrameId);
    this.releaseKeys?.();
    this.releaseKeys = null;
    window.removeEventListener('blur', this.handleWindowBlur);

    if (this.drag) {
      this.drag = null;
      this.showDropPlace(null);
    }
  }

  /** Runs on every frame: the text also scrolls under a pointer that stays in place. */
  private continue(): void {
    if (!this.drag) {
      return;
    }

    this.target.getScrollArea().scrollTop += findScrollStep(
      this.target.getScrollArea(),
      this.drag.y,
    );
    this.updateDropPlace();
    this.animationFrameId = requestAnimationFrame(() => this.continue());
  }

  private updateDropPlace(): void {
    if (this.drag?.state === this.target.getState()) {
      this.showDropPlace(this.findDropPlace(this.drag));
    } else {
      // The note was changed from outside.
      this.cancel();
    }
  }

  private showDropPlace(dropPlace: DropPlace | null): void {
    this.dropPlace = dropPlace;
    this.target.showDropPlace(dropPlace);
  }

  private findDropPlace(drag: Drag): DropPlace | null {
    const { state, startX, x, y } = drag;
    const { left, right, top, bottom } = this.target.getScrollArea().getBoundingClientRect();

    if (x < left || x > right || y < top || y > bottom) {
      return null;
    }

    if (state.selection.kind === 'text') {
      const place = this.target.findPlace(x, y);
      const isChange = moveSelectedText(state, place.nodeIndex, place.offset) !== state;

      return isChange ? { kind: 'text', place } : null;
    }

    // The level follows the hand: it changes when the pointer goes to the side.
    const { start, end } = getSelectedNodeRange(state);
    const smallestDepth = Math.min(...state.nodes.slice(start, end).map((node) => node.depth));
    const depth = smallestDepth + Math.round((x - startX) / this.target.getIndent());
    const nodeIndex = this.target.findNodeIndexBelow(y);
    const place = findNodePlace(state, { nodeIndex, depth }, this.target.isFocusModeOn());

    return place && { kind: 'nodes', place };
  }
}
