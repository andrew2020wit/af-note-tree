import {
  createCursor,
  type EditorState,
  getActiveNode,
  getSelectedNodeRange,
  getTextRange,
} from './editor-state';
import { replaceForbiddenCharacters } from './note-format';
import {
  findParentIndex,
  findPreviousSiblingIndex,
  findSubtreeEnd,
  getNode,
  hasChildren,
  type NoteNode,
  shiftDepth,
} from './note-node';
import { findPreviousVisibleNodeIndex } from './note-visibility';
import { activateNode, selectText } from './navigation-commands';

/** Sets the text of the active node together with the selection in the new text. */
export function changeText(
  state: EditorState,
  text: string,
  anchorOffset: number,
  focusOffset = anchorOffset,
): EditorState {
  const activeNode = getActiveNode(state);
  const allowedText = replaceForbiddenCharacters(text);
  const nodes =
    activeNode.text === allowedText
      ? state.nodes
      : state.nodes.with(state.activeNodeIndex, { ...activeNode, text: allowedText });

  return selectText(nodes === state.nodes ? state : { ...state, nodes }, anchorOffset, focusOffset);
}

/** Enter: adds an empty node or splits the active one, depending on the cursor position. */
export function splitNode(state: EditorState): EditorState {
  const { nodes, activeNodeIndex, selection, nextNodeId } = state;

  if (selection.kind === 'nodes') {
    return state;
  }

  const activeNode = getActiveNode(state);
  const { depth, text } = activeNode;
  const isEmpty = text.trim() === '';

  if (isEmpty && !hasChildren(nodes, activeNodeIndex)) {
    return state;
  }

  const { start, end } = getTextRange(selection);
  const textBefore = text.slice(0, start);
  const textAfter = text.slice(end);
  const isAtStart = textBefore.trim() === '';
  const isAtEnd = textAfter.trim() === '';

  if (isAtStart && isAtEnd && !isEmpty) {
    return deleteSelection(state);
  }

  if (isAtEnd) {
    const newNodeIndex = findSubtreeEnd(nodes, activeNodeIndex);

    return {
      ...state,
      nodes: nodes
        .with(activeNodeIndex, { ...activeNode, text: textBefore })
        .toSpliced(newNodeIndex, 0, { id: nextNodeId, depth, text: '' }),
      activeNodeIndex: newNodeIndex,
      selection: createCursor(0),
      nextNodeId: nextNodeId + 1,
    };
  }

  // Children follow the second part, because they stay right after it in the list.
  const firstNode: NoteNode = isAtStart
    ? { id: nextNodeId, depth, text: '' }
    : { ...activeNode, text: textBefore };
  const secondNode: NoteNode = isAtStart
    ? { ...activeNode, text: textAfter }
    : { id: nextNodeId, depth, text: textAfter };

  return {
    ...state,
    nodes: nodes.toSpliced(activeNodeIndex, 1, firstNode, secondNode),
    // At the start the cursor stays on the new empty node, which would be removed otherwise.
    activeNodeIndex: isAtStart ? activeNodeIndex : activeNodeIndex + 1,
    selection: createCursor(0),
    nextNodeId: nextNodeId + 1,
  };
}

/** Backspace at the start: joins the active node and its children to the previous visible node. */
export function mergeWithPreviousNode(state: EditorState, isFocusModeOn: boolean): EditorState {
  const { nodes, activeNodeIndex } = state;
  const targetNodeIndex = findPreviousVisibleNodeIndex(nodes, activeNodeIndex, isFocusModeOn);

  if (targetNodeIndex === null || state.selection.kind === 'nodes') {
    return state;
  }

  return joinNodes(state, targetNodeIndex, activeNodeIndex);
}

/** Delete at the end: joins the next node and its children to the active node. */
export function mergeWithNextNode(state: EditorState): EditorState {
  const { nodes, activeNodeIndex } = state;
  // The next node is visible in focus mode too: it is the first child, or there are no children.
  const nextNodeIndex = activeNodeIndex + 1;

  if (nextNodeIndex === nodes.length || state.selection.kind === 'nodes') {
    return state;
  }

  return joinNodes(state, activeNodeIndex, nextNodeIndex);
}

/** Appends the text of the source node to the target node, which also receives its children. */
function joinNodes(
  state: EditorState,
  targetNodeIndex: number,
  sourceNodeIndex: number,
): EditorState {
  const { nodes } = state;
  const targetNode = getNode(nodes, targetNodeIndex);
  const sourceNode = getNode(nodes, sourceNodeIndex);
  const subtreeEnd = findSubtreeEnd(nodes, sourceNodeIndex);
  const descendants = nodes.slice(sourceNodeIndex + 1, subtreeEnd);

  return {
    ...state,
    nodes: nodes
      .toSpliced(
        sourceNodeIndex,
        subtreeEnd - sourceNodeIndex,
        ...shiftDepth(descendants, targetNode.depth - sourceNode.depth),
      )
      .with(targetNodeIndex, { ...targetNode, text: targetNode.text + sourceNode.text }),
    activeNodeIndex: targetNodeIndex,
    selection: createCursor(targetNode.text.length),
  };
}

/** Tab: makes the selected nodes children of the previous sibling. */
export function indentNodes(state: EditorState): EditorState {
  const { nodes } = state;
  const { start, end } = getSelectedNodeRange(state);

  if (findPreviousSiblingIndex(nodes, start) === null) {
    return state;
  }

  return {
    ...state,
    nodes: nodes.toSpliced(start, end - start, ...shiftDepth(nodes.slice(start, end), 1)),
  };
}

/** Shift+Tab: moves the selected nodes right after their parent. Their siblings stay with it. */
export function outdentNodes(state: EditorState): EditorState {
  const { nodes, selection } = state;
  const { start, end } = getSelectedNodeRange(state);
  const selectedNodes = nodes.slice(start, end);
  const parentIndex = findParentIndex(nodes, start);
  const { depth } = getNode(nodes, start);

  // Selected nodes that belong to different parents have no common place to move to.
  if (parentIndex === null || selectedNodes.some((node) => node.depth < depth)) {
    return state;
  }

  const parentSubtreeEnd = findSubtreeEnd(nodes, parentIndex);
  const indexChange = parentSubtreeEnd - end;

  return {
    ...state,
    nodes: [
      ...nodes.slice(0, start),
      ...nodes.slice(end, parentSubtreeEnd),
      ...shiftDepth(selectedNodes, -1),
      ...nodes.slice(parentSubtreeEnd),
    ],
    activeNodeIndex: state.activeNodeIndex + indexChange,
    selection:
      selection.kind === 'nodes'
        ? { kind: 'nodes', focusNodeIndex: selection.focusNodeIndex + indexChange }
        : selection,
  };
}

/** Deletes the selected text or the selected nodes. */
export function deleteSelection(state: EditorState): EditorState {
  if (state.selection.kind === 'nodes') {
    return deleteSelectedNodes(state);
  }

  const { text } = getActiveNode(state);
  const { start, end } = getTextRange(state.selection);

  return changeText(state, text.slice(0, start) + text.slice(end), start);
}

function deleteSelectedNodes(state: EditorState): EditorState {
  const { start, end } = getSelectedNodeRange(state);
  const { depth } = getNode(state.nodes, start);
  const nodes = state.nodes.toSpliced(start, end - start);

  if (nodes.length === 0) {
    return {
      nodes: [{ id: state.nextNodeId, depth: 0, text: '' }],
      activeNodeIndex: 0,
      selection: createCursor(0),
      nextNodeId: state.nextNodeId + 1,
    };
  }

  const nextState: EditorState = { ...state, nodes };

  if (nodes[start]?.depth === depth) {
    return activateNode(nextState, start, 0);
  }

  // There is no next sibling: take the previous one, or the parent.
  return activateNode(
    nextState,
    nodes.findLastIndex((node, i) => i < start && node.depth <= depth),
  );
}
