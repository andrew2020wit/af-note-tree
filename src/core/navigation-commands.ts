import {
  createCursor,
  type EditorState,
  getActiveNode,
  getSelectedNodeRange,
} from './editor-state';
import {
  findFirstChildIndex,
  findNextSiblingIndex,
  findParentIndex,
  findPreviousSiblingIndex,
  getNode,
} from './note-node';
import {
  findNextVisibleNodeIndex,
  findPreviousVisibleNodeIndex,
  findVisibleNodeIndexes,
} from './note-visibility';

/** Makes the node active. Without an offset, the cursor goes to the end of the text. */
export function activateNode(
  state: EditorState,
  nodeIndex: number,
  cursorOffset = Infinity,
): EditorState {
  const { text } = getNode(state.nodes, nodeIndex);

  return {
    ...state,
    activeNodeIndex: nodeIndex,
    selection: createCursor(limitOffset(cursorOffset, text)),
  };
}

/** Moves the cursor or selects text inside the active node. */
export function selectText(
  state: EditorState,
  anchorOffset: number,
  focusOffset: number,
): EditorState {
  const { text } = getActiveNode(state);
  const { selection } = state;
  const limitedAnchorOffset = limitOffset(anchorOffset, text);
  const limitedFocusOffset = limitOffset(focusOffset, text);

  if (
    selection.kind === 'text' &&
    selection.anchorOffset === limitedAnchorOffset &&
    selection.focusOffset === limitedFocusOffset
  ) {
    return state;
  }

  return {
    ...state,
    selection: {
      kind: 'text',
      anchorOffset: limitedAnchorOffset,
      focusOffset: limitedFocusOffset,
    },
  };
}

/** Selects whole nodes from the active one to the given one. The active node stays the same. */
export function selectNodes(state: EditorState, focusNodeIndex: number): EditorState {
  getNode(state.nodes, focusNodeIndex);

  return { ...state, selection: { kind: 'nodes', focusNodeIndex } };
}

/** Selects all nodes. The first one becomes active, because a selection starts from it. */
export function selectAllNodes(state: EditorState): EditorState {
  return selectNodes({ ...state, activeNodeIndex: 0 }, state.nodes.length - 1);
}

/**
 * Moves the end of the node selection up: takes out its lowest nodes when it goes down from
 * the active node, otherwise adds the node above. Always changes what is selected, although
 * a selected node brings its subtree along.
 */
export function extendNodeSelectionUp(state: EditorState, isFocusModeOn: boolean): EditorState {
  const { nodes, activeNodeIndex, selection } = state;
  const focusNodeIndex = selection.kind === 'nodes' ? selection.focusNodeIndex : activeNodeIndex;
  const visibleNodeIndexes = findVisibleNodeIndexes(nodes, activeNodeIndex, isFocusModeOn);
  const { start, end } = getSelectedNodeRange(state);

  const smallerFocusNodeIndex = visibleNodeIndexes.findLast(
    (nodeIndex) =>
      nodeIndex >= activeNodeIndex &&
      nodeIndex < focusNodeIndex &&
      getSelectedNodeRange(selectNodes(state, nodeIndex)).end < end,
  );
  const nextFocusNodeIndex =
    smallerFocusNodeIndex ?? visibleNodeIndexes.findLast((nodeIndex) => nodeIndex < start);

  return nextFocusNodeIndex === undefined ? state : selectNodes(state, nextFocusNodeIndex);
}

/** The reverse of `extendNodeSelectionUp`. */
export function extendNodeSelectionDown(state: EditorState, isFocusModeOn: boolean): EditorState {
  const { nodes, activeNodeIndex, selection } = state;
  const visibleNodeIndexes = findVisibleNodeIndexes(nodes, activeNodeIndex, isFocusModeOn);
  let firstCandidateIndex = activeNodeIndex + 1;

  if (selection.kind === 'nodes') {
    firstCandidateIndex =
      selection.focusNodeIndex < activeNodeIndex
        ? selection.focusNodeIndex + 1
        : getSelectedNodeRange(state).end;
  }

  const nextFocusNodeIndex = visibleNodeIndexes.find(
    (nodeIndex) => nodeIndex >= firstCandidateIndex,
  );

  return nextFocusNodeIndex === undefined ? state : selectNodes(state, nextFocusNodeIndex);
}

/** Puts the cursor before the first selected node. */
export function moveToSelectionStart(state: EditorState): EditorState {
  return activateNode(state, getSelectedNodeRange(state).start, 0);
}

/** Puts the cursor after the last visible selected node. */
export function moveToSelectionEnd(state: EditorState, isFocusModeOn: boolean): EditorState {
  const { nodes, activeNodeIndex } = state;
  const { end } = getSelectedNodeRange(state);
  const nodeIndex = findVisibleNodeIndexes(nodes, activeNodeIndex, isFocusModeOn).findLast(
    (visibleNodeIndex) => visibleNodeIndex < end,
  );

  return activateNode(state, nodeIndex ?? activeNodeIndex);
}

export function moveToPreviousSibling(state: EditorState): EditorState {
  return activateFoundNode(state, findPreviousSiblingIndex(state.nodes, state.activeNodeIndex));
}

export function moveToNextSibling(state: EditorState): EditorState {
  return activateFoundNode(state, findNextSiblingIndex(state.nodes, state.activeNodeIndex));
}

export function moveToParent(state: EditorState): EditorState {
  return activateFoundNode(state, findParentIndex(state.nodes, state.activeNodeIndex));
}

export function moveToFirstChild(state: EditorState): EditorState {
  return activateFoundNode(state, findFirstChildIndex(state.nodes, state.activeNodeIndex));
}

export function moveToPreviousVisibleNode(
  state: EditorState,
  isFocusModeOn: boolean,
  cursorOffset?: number,
): EditorState {
  const { nodes, activeNodeIndex } = state;
  const nodeIndex = findPreviousVisibleNodeIndex(nodes, activeNodeIndex, isFocusModeOn);

  return activateFoundNode(state, nodeIndex, cursorOffset);
}

export function moveToNextVisibleNode(
  state: EditorState,
  isFocusModeOn: boolean,
  cursorOffset?: number,
): EditorState {
  const { nodes, activeNodeIndex } = state;
  const nodeIndex = findNextVisibleNodeIndex(nodes, activeNodeIndex, isFocusModeOn);

  return activateFoundNode(state, nodeIndex, cursorOffset);
}

function activateFoundNode(
  state: EditorState,
  nodeIndex: number | null,
  cursorOffset?: number,
): EditorState {
  return nodeIndex === null ? state : activateNode(state, nodeIndex, cursorOffset);
}

function limitOffset(offset: number, text: string): number {
  return Math.max(0, Math.min(offset, text.length));
}
