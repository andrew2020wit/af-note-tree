import { type EditorState, getActiveNode, getNode } from '../../../core';
import type { Settings } from '../../../shared/settings';
import { NodeList } from './node-list';
import type { ShownPlace, ShownPlaces } from './shown-places';
import type { OpenNote } from './open-note';
import type { DropPlace } from './selection-drag';
import { ScrollPosition } from './scroll-position';
import { type CursorRect, getCursorRect, isTextWithin, type TextPlace } from './text-geometry';

/** Elements of the page that Angular keeps while the editor is open. */
export interface NoteLayoutElements {
  scrollArea: HTMLElement;
  article: HTMLElement;
  /** Continues the background under the scroll bar. */
  scrollBarSurface: HTMLElement;
  /** See `ScrollPosition`. */
  spaceAbove: HTMLElement;
  spaceBelow: HTMLElement;
  nodeList: HTMLElement;
  cursor: HTMLElement;
  /** Shows the suggested rest of the typed word. */
  completion: HTMLElement;
  /** Shows the language of the keyboard near the cursor. */
  languageMarker: HTMLElement;
  /** Shows where a dragged selection would land. */
  dropMark: HTMLElement;
}

/** What has to be on the screen. Angular has already drawn the nodes when it gets here. */
export interface DrawnNote {
  note: OpenNote;
  state: EditorState;
  visibleNodeIndexes: ReadonlySet<number>;
  /** Of the cursor. */
  place: TextPlace;
  settings: Settings;
}

const largestScrollMargin = 48;

/** Between the cursor and the language marker. Relative to the height of the cursor. */
const markerDistance = 0.35;
const markerSpaceAbove = 0.02;

/**
 * Places what depends on the size of the text: shows and hides nodes for focus mode, puts the
 * cursor to its place, and scrolls so that the text does not jump under the eyes of the user.
 */
export class NoteLayout {
  readonly nodeList: NodeList;

  private readonly elements: NoteLayoutElements;
  private readonly scrollPosition: ScrollPosition;
  private shownNote: OpenNote | null = null;
  /** The last state drawn on the page. */
  private shownState: EditorState | null = null;
  private shownSettings: Settings | null = null;
  /** Distance from the top of the list to the active node when it was last drawn. */
  private shownTop = 0;
  private readonly shownPlaces: ShownPlaces;

  constructor(elements: NoteLayoutElements, shownPlaces: ShownPlaces) {
    this.elements = elements;
    this.shownPlaces = shownPlaces;
    this.nodeList = new NodeList(elements.nodeList);
    this.scrollPosition = new ScrollPosition(
      elements.scrollArea,
      elements.scrollBarSurface,
      elements.article,
      elements.spaceAbove,
      elements.spaceBelow,
    );
  }

  /** While the user works with the mouse, the text under the pointer stays in place. */
  update(drawnNote: DrawnNote, isMouseActive: boolean): void {
    const { state, settings } = drawnNote;
    const isVisibilityChanged = this.updateVisibility(drawnNote, isMouseActive);

    if (settings !== this.shownSettings && !isVisibilityChanged) {
      this.returnToPlace(state);
    }

    this.placeCursor(drawnNote);
    this.scrollToCursor(drawnNote, isVisibilityChanged, isMouseActive);
    this.rememberPlace(state);
    this.shownSettings = settings;
  }

  /** The text wraps in another way after a change of the width. */
  updateAfterResize(drawnNote: DrawnNote): void {
    this.returnToPlace(drawnNote.state);
    this.placeCursor(drawnNote);
  }

  /** Whether the nodes on the page are the ones in the state. */
  isCurrent({ nodes, activeNodeIndex }: EditorState): boolean {
    const { shownState } = this;

    return shownState?.nodes === nodes && shownState.activeNodeIndex === activeNodeIndex;
  }

  /**
   * The place is given by the active node, or by the first node in the window when the active
   * one is out of view.
   */
  rememberPlace(state: EditorState): void {
    if (state !== this.shownState || !this.shownNote) {
      return;
    }

    const { nodes, activeNodeIndex } = state;
    const { top: areaTop, bottom: areaBottom } = this.elements.scrollArea.getBoundingClientRect();
    const activeRect = this.getNodeRect(activeNodeIndex);
    const isActiveNodeInView = activeRect.bottom > areaTop && activeRect.top < areaBottom;
    const nodeIndex = isActiveNodeInView
      ? activeNodeIndex
      : this.nodeList.findNodeIndexAt(areaTop, nodes.length);

    this.shownPlaces.set(this.shownNote, {
      state,
      nodeId: getNode(nodes, nodeIndex).id,
      top: this.getNodeRect(nodeIndex).top - areaTop,
      isAtStart: this.scrollPosition.get() === 0,
    });
  }

  handleScroll(state: EditorState): void {
    this.scrollPosition.moveScrollBarSurface();
    this.rememberPlace(state);
  }

  removeHiddenSpace(): void {
    this.scrollPosition.removeHiddenSpace();
  }

  placeCursor({ state, place, settings }: DrawnNote): void {
    const textElement = this.nodeList.getTextElement(state.activeNodeIndex);
    const listRect = this.elements.nodeList.getBoundingClientRect();
    this.shownTop = textElement.getBoundingClientRect().top - listRect.top;

    if (state.selection.kind === 'nodes') {
      return;
    }

    const cursorRect = getCursorRect(textElement, place);
    const { style } = this.elements.cursor;

    // Whole pixels of the screen keep the edges sharp at any scale.
    const width = Math.max(alignToPixels(settings.cursorThickness), 1 / devicePixelRatio);
    // Rounding to the right keeps the cursor off the letter before it.
    const left = alignToPixels(cursorRect.left - width / 2, Math.ceil);
    const top = alignToPixels(cursorRect.top);
    style.width = `${width}px`;
    style.height = `${alignToPixels(cursorRect.bottom - cursorRect.top)}px`;
    style.transform = `translate(${left - listRect.left}px, ${top - listRect.top}px)`;

    if (!this.elements.completion.hidden) {
      this.placeCompletion(cursorRect);
    }

    if (!this.elements.languageMarker.hidden) {
      this.placeLanguageMarker(textElement, cursorRect);
    }
  }

  /** Whether the user can see the suggested rest of the word. There may be no space for it. */
  isCompletionVisible(): boolean {
    const { hidden, style } = this.elements.completion;

    return !hidden && style.visibility !== 'hidden';
  }

  showDropPlace(dropPlace: DropPlace | null, { nodes }: EditorState): void {
    const { dropMark, nodeList } = this.elements;
    dropMark.hidden = dropPlace === null;

    if (dropPlace?.kind === 'text') {
      const { place } = dropPlace;
      const cursorRect = getCursorRect(this.nodeList.getTextElement(place.nodeIndex), place);
      const listRect = nodeList.getBoundingClientRect();
      dropMark.className = 'drop-mark text-place';
      dropMark.style.left = `${cursorRect.left - listRect.left}px`;
      dropMark.style.top = `${cursorRect.top - listRect.top}px`;
      dropMark.style.height = `${cursorRect.bottom - cursorRect.top}px`;
    } else if (dropPlace) {
      const { nodeIndex, depth } = dropPlace.place;
      dropMark.className = 'drop-mark node-place';
      dropMark.style.left = '';
      dropMark.style.top = `${this.nodeList.getTopOfNode(nodeIndex, nodes.length)}px`;
      dropMark.style.height = '';
      dropMark.style.setProperty('--depth', `${depth}`);
    }
  }

  /** The place of the cursor, or of the end of the node selection that the user moves. */
  getMovingEndRect({ state, visibleNodeIndexes, place }: Omit<DrawnNote, 'note' | 'settings'>): {
    top: number;
    bottom: number;
  } {
    const { activeNodeIndex, selection } = state;

    if (selection.kind === 'text') {
      return getCursorRect(this.nodeList.getTextElement(activeNodeIndex), place);
    }

    // The node may be hidden after selecting everything. Then its visible ancestor stands for it.
    const nodeIndex = [...visibleNodeIndexes].findLast(
      (visibleNodeIndex) => visibleNodeIndex <= selection.focusNodeIndex,
    );

    return this.getNodeRect(nodeIndex ?? activeNodeIndex);
  }

  /** Right after the typed letters, on the same line. */
  private placeCompletion({ left, top, bottom }: CursorRect): void {
    const { completion, nodeList, scrollArea } = this.elements;
    const { width, height } = completion.getBoundingClientRect();
    const listRect = nodeList.getBoundingClientRect();
    const areaRight = scrollArea.getBoundingClientRect().left + scrollArea.clientWidth;
    completion.style.left = `${left - listRect.left}px`;
    completion.style.top = `${(top + bottom - height) / 2 - listRect.top}px`;
    completion.style.visibility = left + width > areaRight ? 'hidden' : '';
  }

  /**
   * To the right of the cursor when there is no text. Otherwise below it, in the space between the
   * lines, which has enough height for small capital letters.
   */
  private placeLanguageMarker(textElement: HTMLElement, cursorRect: CursorRect): void {
    const { languageMarker, nodeList, scrollArea } = this.elements;
    const { width, height } = languageMarker.getBoundingClientRect();
    const { top: cursorTop, bottom: cursorBottom } = cursorRect;
    const lineHeight = cursorBottom - cursorTop;
    const areaRight = scrollArea.getBoundingClientRect().left + scrollArea.clientWidth;
    const lastLeft = areaRight - width - lineHeight * markerDistance;
    let left = cursorRect.left + lineHeight * markerDistance;
    let top = (cursorTop + cursorBottom - height) / 2;
    const sideRect = new DOMRect(
      cursorRect.left,
      cursorTop,
      left + width - cursorRect.left,
      lineHeight,
    );

    if (left > lastLeft || isTextWithin(textElement, sideRect)) {
      const firstLeft = textElement.getBoundingClientRect().left;
      left = Math.max(Math.min(cursorRect.left - width / 2, lastLeft), firstLeft);
      top = cursorBottom + lineHeight * markerSpaceAbove;
    }

    const listRect = nodeList.getBoundingClientRect();
    languageMarker.style.transform = `translate(${alignToPixels(left) - listRect.left}px, ${alignToPixels(top) - listRect.top}px)`;
  }

  private returnToPlace(state: EditorState): void {
    const { scrollArea } = this.elements;
    const place = this.shownNote && this.shownPlaces.get(this.shownNote);

    // The beginning of the note stays in view together with its name.
    if (place?.state === state && scrollArea.scrollTop > 0) {
      scrollArea.scrollTop += this.findTopChange(state, place) ?? 0;
    }
  }

  /** How far the node of the place has gone from it. `null` when the node is not visible. */
  private findTopChange({ nodes }: EditorState, { nodeId, top }: ShownPlace): number | null {
    const nodeIndex = nodes.findIndex((node) => node.id === nodeId);

    if (nodeIndex === -1 || this.nodeList.isHidden(nodeIndex)) {
      return null;
    }

    const { top: areaTop } = this.elements.scrollArea.getBoundingClientRect();

    return this.getNodeRect(nodeIndex).top - areaTop - top;
  }

  /** Returns `false` when the note is shown for the first time. */
  private returnToNote({ note, state }: DrawnNote): boolean {
    const place = this.shownPlaces.get(note);
    const topChange = place ? this.findTopChange(state, place) : null;

    if (!place || topChange === null) {
      this.scrollPosition.set(0);

      return false;
    }

    this.scrollPosition.set(place.isAtStart ? 0 : this.scrollPosition.get() + topChange);

    return true;
  }

  private getNodeRect(nodeIndex: number): DOMRect {
    return this.nodeList.getTextElement(nodeIndex).getBoundingClientRect();
  }

  /**
   * Shows and hides nodes for focus mode, and puts the active one back to the same height in
   * the window. The rest of the page is already in line with the state, so a node that has
   * just become active is still at the place where the user saw it. Returns whether anything
   * was shown or hidden.
   */
  private updateVisibility(
    { note, state, visibleNodeIndexes }: DrawnNote,
    isMouseActive: boolean,
  ): boolean {
    const { nodes, activeNodeIndex } = state;
    const { nodeList, scrollPosition } = this;
    const changedElements = nodeList.findVisibilityChanges(visibleNodeIndexes, nodes.length);

    if (changedElements.length === 0) {
      return false;
    }

    const textElement = nodeList.getTextElement(activeNodeIndex);
    const wasVisible = !nodeList.isHidden(activeNodeIndex);
    // Nodes moved with the mouse stay where they were dropped.
    const previousTop = isMouseActive
      ? textElement.getBoundingClientRect().top
      : this.getPreviousTop(state, textElement);
    const previousPosition = scrollPosition.get();

    for (const changedElement of changedElements) {
      changedElement.hidden = !changedElement.hidden;
    }

    if (wasVisible && note === this.shownNote) {
      // The browser may have scrolled by itself, because the note has another height now.
      const topInNote = textElement.getBoundingClientRect().top + scrollPosition.get();
      scrollPosition.set(topInNote - previousTop);
    } else {
      scrollPosition.set(previousPosition);
    }

    return true;
  }

  /** A node that was active before may have been moved by a command, for example by Shift+Tab. */
  private getPreviousTop(state: EditorState, activeTextElement: HTMLElement): number {
    const { shownState, shownTop } = this;
    const wasActive =
      shownState !== null && getActiveNode(shownState).id === getActiveNode(state).id;

    return wasActive
      ? this.elements.nodeList.getBoundingClientRect().top + shownTop
      : activeTextElement.getBoundingClientRect().top;
  }

  /** Keeps the cursor, or the moving end of the node selection, away from the edges. */
  private scrollToCursor(
    drawnNote: DrawnNote,
    isVisibilityChanged: boolean,
    isMouseActive: boolean,
  ): void {
    const { note, state } = drawnNote;
    const { scrollArea } = this.elements;
    const isSameState = state === this.shownState;

    if (isSameState && !isVisibilityChanged) {
      return;
    }

    const isAnotherNote = note !== this.shownNote;
    this.shownNote = note;
    this.shownState = state;

    const isKnownNote = isAnotherNote && this.returnToNote(drawnNote);

    if (
      isKnownNote ? this.shownPlaces.get(note)?.state === state : !isAnotherNote && isMouseActive
    ) {
      return;
    }

    const { top, bottom } = this.getMovingEndRect(drawnNote);
    const areaRect = scrollArea.getBoundingClientRect();
    let margin = Math.min(largestScrollMargin, areaRect.height / 4);

    if (isAnotherNote && !isKnownNote) {
      // A note opens with some text around the cursor.
      margin = areaRect.height / 3;
    } else if (isSameState) {
      // Focus mode was switched. Only a cursor outside the window has to move.
      margin = 0;
    }

    const position = this.scrollPosition.get();

    if (top + position < areaRect.bottom - margin && top < areaRect.top + margin) {
      // The beginning of the note fits into the window together with its name.
      this.scrollPosition.set(0);
    } else if (top < areaRect.top + margin) {
      scrollArea.scrollTop += top - areaRect.top - margin;
    } else if (bottom > areaRect.bottom - margin) {
      scrollArea.scrollTop += bottom - areaRect.bottom + margin;
    }
  }
}

function alignToPixels(value: number, round = Math.round): number {
  return round(value * devicePixelRatio) / devicePixelRatio;
}
