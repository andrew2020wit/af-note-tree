import {
  type EditorState,
  getActiveNode,
  getSelectedNodeRange,
  getTextRange,
} from './editor-state';
import { replaceRange, sliceText } from './formatted-text';
import { getNode, type NoteNode, setNodeText } from './note-node';
import { findVisibleNodeIndexes } from './note-visibility';

/** A place for whole nodes: right before the node with this index, or after the last one. */
export interface NodePlace {
  readonly nodeIndex: number;
  /** Depth that the moved nodes get. It decides which node becomes their parent. */
  readonly depth: number;
}

/**
 * Moves the selected text of the active node to another place of the note, exactly as it is.
 * The text stays selected, so its node becomes active.
 */
export function moveSelectedText(
  state: EditorState,
  targetNodeIndex: number,
  targetOffset: number,
): EditorState {
  const { nodes, activeNodeIndex, selection } = state;

  if (selection.kind === 'nodes') {
    return state;
  }

  const activeNode = getActiveNode(state);
  const targetNode = getNode(nodes, targetNodeIndex);
  const { start, end } = getTextRange(selection);
  const movedText = sliceText(activeNode, start, end);
  const remainingText = replaceRange(activeNode, { start, end }, { text: '' });
  const isSameNode = targetNodeIndex === activeNodeIndex;

  if (movedText.text === '' || (isSameNode && targetOffset >= start && targetOffset <= end)) {
    return state;
  }

  const targetText = isSameNode ? remainingText : targetNode;
  const isAfterMovedText = isSameNode && targetOffset > end;
  const newOffset = Math.min(
    isAfterMovedText ? targetOffset - movedText.text.length : targetOffset,
    targetText.text.length,
  );

  const newTargetText = replaceRange(targetText, { start: newOffset, end: newOffset }, movedText);

  return {
    ...state,
    nodes: nodes
      .with(activeNodeIndex, setNodeText(activeNode, remainingText))
      .with(targetNodeIndex, setNodeText(targetNode, newTargetText)),
    activeNodeIndex: targetNodeIndex,
    selection: {
      kind: 'text',
      anchorOffset: newOffset,
      focusOffset: newOffset + movedText.text.length,
    },
  };
}

/**
 * The closest place to the wanted one where the selected nodes can be moved. No other node may
 * get another parent, so the depth is limited by the nodes around the place. Returns `null`
 * when nothing would change there.
 */
export function findNodePlace(
  state: EditorState,
  { nodeIndex, depth }: NodePlace,
  isFocusModeOn: boolean,
): NodePlace | null {
  const { nodes, activeNodeIndex, selection } = state;

  if (selection.kind === 'text') {
    return null;
  }

  // Everything inside the selection means its own place, where only the depth can change.
  const { start, end } = getSelectedNodeRange(state);
  const isOwnPlace = nodeIndex >= start && nodeIndex <= end;
  const placeIndex = isOwnPlace ? start : nodeIndex;
  const nodeBelow = nodes[isOwnPlace ? end : nodeIndex];
  // Nodes that focus mode hides between this node and the place belong to its subtree.
  const nodeIndexAbove = findVisibleNodeIndexes(nodes, activeNodeIndex, isFocusModeOn).findLast(
    (visibleNodeIndex) =>
      visibleNodeIndex < placeIndex && (visibleNodeIndex < start || visibleNodeIndex >= end),
  );

  const smallestDepth = nodeBelow?.depth ?? 0;
  const largestDepth = nodeIndexAbove === undefined ? 0 : getNode(nodes, nodeIndexAbove).depth + 1;

  if (smallestDepth > largestDepth) {
    return null;
  }

  const placeDepth = Math.min(Math.max(depth, smallestDepth), largestDepth);
  const selectedNodes = nodes.slice(start, end);
  const isUnchanged =
    isOwnPlace &&
    placeNodes(selectedNodes, placeDepth).every(
      (node, i) => node.depth === selectedNodes[i]?.depth,
    );

  return isUnchanged ? null : { nodeIndex: placeIndex, depth: placeDepth };
}

/** Moves the selected nodes with their subtrees, see `findNodePlace`. They stay selected. */
export function moveSelectedNodes(
  state: EditorState,
  wantedPlace: NodePlace,
  isFocusModeOn: boolean,
): EditorState {
  const { nodes, activeNodeIndex, selection } = state;
  const place = findNodePlace(state, wantedPlace, isFocusModeOn);

  if (!place || selection.kind === 'text') {
    return state;
  }

  const { start, end } = getSelectedNodeRange(state);
  const newStart = place.nodeIndex > start ? place.nodeIndex - (end - start) : place.nodeIndex;
  const indexChange = newStart - start;

  return {
    ...state,
    nodes: nodes
      .toSpliced(start, end - start)
      .toSpliced(newStart, 0, ...placeNodes(nodes.slice(start, end), place.depth)),
    activeNodeIndex: activeNodeIndex + indexChange,
    selection: { kind: 'nodes', focusNodeIndex: selection.focusNodeIndex + indexChange },
  };
}

/** Nodes whose parents are not in the list get the depth. The others stay with their parents. */
function placeNodes(nodes: readonly NoteNode[], depth: number): NoteNode[] {
  let rootDepth = Infinity;

  return nodes.map((node) => {
    rootDepth = Math.min(rootDepth, node.depth);

    return { ...node, depth: depth + node.depth - rootDepth };
  });
}
