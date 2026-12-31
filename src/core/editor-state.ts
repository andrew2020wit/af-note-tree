import { isBoldAtCursor, isRangeBold, type Range, trimText } from './formatted-text';
import { parseNodes } from './note-format';
import { getNode, hasChildren, type NoteNode, removeEmptyLeaves, setNodeText } from './note-node';

/** Selection inside the active node. Equal offsets mean a cursor. */
export interface TextSelection {
  readonly kind: 'text';
  readonly anchorOffset: number;
  readonly focusOffset: number;
  /**
   * The format that the user has chosen for the text typed next. It is valid until the cursor moves.
   * Without it, typed text looks like the text before the cursor.
   */
  readonly isTypingBold?: boolean;
}

/** Selection of whole nodes with their subtrees, from the active node to the focus node. */
export interface NodeSelection {
  readonly kind: 'nodes';
  readonly focusNodeIndex: number;
}

/** Immutable state of an open note. There is always at least one node. */
export interface EditorState {
  readonly nodes: readonly NoteNode[];
  readonly activeNodeIndex: number;
  readonly selection: TextSelection | NodeSelection;
  readonly nextNodeId: number;
}

/** Opens a note. A position that does not exist falls back to the first node. */
export function createEditorState(noteText: string, activeNodeIndex = 0): EditorState {
  const contents = parseNodes(noteText);

  if (contents.length === 0) {
    contents.push({ depth: 0, text: '' });
  }

  const nodes = contents.map((content, i): NoteNode => ({ id: i, ...content }));
  const existingNodeIndex = nodes[activeNodeIndex] ? activeNodeIndex : 0;

  return {
    nodes,
    activeNodeIndex: existingNodeIndex,
    selection: createCursor(getNode(nodes, existingNodeIndex).text.length),
    nextNodeId: nodes.length,
  };
}

export function createCursor(offset: number): TextSelection {
  return { kind: 'text', anchorOffset: offset, focusOffset: offset };
}

export function getActiveNode(state: EditorState): NoteNode {
  return getNode(state.nodes, state.activeNodeIndex);
}

/**
 * Index to remember for opening the note again. An empty active node is not written to the
 * file, so the node above stands for it.
 */
export function findRememberedNodeIndex(state: EditorState): number {
  const { nodes, activeNodeIndex } = state;
  const isWritten = getActiveNode(state).text.trim() !== '' || hasChildren(nodes, activeNodeIndex);

  return isWritten ? activeNodeIndex : Math.max(activeNodeIndex - 1, 0);
}

/** Selected part of the active node text, regardless of the selection direction. */
export function getTextRange(selection: TextSelection): Range {
  return {
    start: Math.min(selection.anchorOffset, selection.focusOffset),
    end: Math.max(selection.anchorOffset, selection.focusOffset),
  };
}

/** Whether text typed now would be bold. Text typed instead of a selection looks like its start. */
export function isTypingBold(state: EditorState): boolean {
  const { selection } = state;

  if (selection.kind === 'nodes') {
    return false;
  }

  const { start, end } = getTextRange(selection);
  const activeNode = getActiveNode(state);

  return (
    selection.isTypingBold ??
    (start < end
      ? isRangeBold(activeNode, { start, end: start + 1 })
      : isBoldAtCursor(activeNode, start))
  );
}

/** Selected nodes with their subtrees. Without a node selection, the active subtree. */
export function getSelectedNodeRange(state: EditorState): Range {
  const focusNodeIndex =
    state.selection.kind === 'nodes' ? state.selection.focusNodeIndex : state.activeNodeIndex;
  const start = Math.min(state.activeNodeIndex, focusNodeIndex);
  let end = Math.max(state.activeNodeIndex, focusNodeIndex) + 1;

  const smallestDepth = Math.min(...state.nodes.slice(start, end).map((node) => node.depth));

  while ((state.nodes[end]?.depth ?? 0) > smallestDepth) {
    end++;
  }

  return { start, end };
}

/** Trims the text of inactive nodes and removes those that are empty and have no children. */
export function cleanUpInactiveNodes(state: EditorState): EditorState {
  const activeNode = getActiveNode(state);

  const trimmedNodes = state.nodes.map((node) =>
    node === activeNode || node.text === node.text.trim()
      ? node
      : setNodeText(node, trimText(node)),
  );
  const nodes = removeEmptyLeaves(trimmedNodes, activeNode);

  if (nodes.length === state.nodes.length && nodes.every((node, i) => node === state.nodes[i])) {
    return state;
  }

  const activeNodeIndex = nodes.indexOf(activeNode);

  if (state.selection.kind === 'text') {
    return { ...state, nodes, activeNodeIndex };
  }

  // If the focus node itself is removed, the closest node above it takes its place.
  const remainingNodeIndexes = new Map(nodes.map((node, i) => [node.id, i]));
  const focusNode = state.nodes
    .slice(0, state.selection.focusNodeIndex + 1)
    .findLast((node) => remainingNodeIndexes.has(node.id));
  const focusNodeIndex = focusNode && remainingNodeIndexes.get(focusNode.id);

  return {
    ...state,
    nodes,
    activeNodeIndex,
    selection: {
      kind: 'nodes',
      focusNodeIndex: focusNodeIndex ?? activeNodeIndex,
    },
  };
}
