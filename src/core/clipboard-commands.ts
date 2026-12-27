import { changeText, deleteSelection } from './editing-commands';
import {
  createCursor,
  type EditorState,
  getActiveNode,
  getSelectedNodeRange,
  getTextRange,
  type TextSelection,
} from './editor-state';
import { hasLineBreak, parseNodes, serializeNodes } from './note-format';
import {
  findSubtreeEnd,
  getNode,
  hasChildren,
  type NodeContent,
  type NoteNode,
  type Range,
} from './note-node';

/** Text of the selection for the clipboard. Whole nodes use the note file format. */
export function getSelectionText(state: EditorState): string {
  if (state.selection.kind === 'text') {
    const { start, end } = getTextRange(state.selection);

    return getActiveNode(state).text.slice(start, end);
  }

  const { start, end } = getSelectedNodeRange(state);
  const selectedNodes = state.nodes.slice(start, end);
  const smallestDepth = Math.min(...selectedNodes.map((node) => node.depth));

  return serializeNodes(
    selectedNodes.map(({ depth, text }) => ({ depth: depth - smallestDepth, text })),
  );
}

/**
 * Pastes text instead of the selection. A single line goes into the active node. Several
 * lines become nodes after the active one, or instead of it when it is empty.
 */
export function pasteText(state: EditorState, text: string): EditorState {
  const contents = parseNodes(text);

  if (state.selection.kind === 'nodes') {
    return contents.length === 0
      ? state
      : replaceNodes(state, getSelectedNodeRange(state), contents);
  }

  if (!hasLineBreak(text)) {
    return insertText(state, state.selection, text.replace(/^\t+/, ''));
  }

  if (contents.length <= 1) {
    return insertText(state, state.selection, contents[0]?.text ?? '');
  }

  const stateWithoutSelection = deleteSelection(state);
  const { nodes, activeNodeIndex } = stateWithoutSelection;
  const isEmptyLeaf =
    getActiveNode(stateWithoutSelection).text.trim() === '' && !hasChildren(nodes, activeNodeIndex);
  const subtreeEnd = findSubtreeEnd(nodes, activeNodeIndex);

  return replaceNodes(
    stateWithoutSelection,
    { start: isEmptyLeaf ? activeNodeIndex : subtreeEnd, end: subtreeEnd },
    contents,
  );
}

function insertText(
  state: EditorState,
  selection: TextSelection,
  insertedText: string,
): EditorState {
  if (insertedText === '') {
    return state;
  }

  const { text } = getActiveNode(state);
  const { start, end } = getTextRange(selection);

  return changeText(
    state,
    text.slice(0, start) + insertedText + text.slice(end),
    start + insertedText.length,
  );
}

/** Puts new nodes in place of the range. The last of them becomes active. */
function replaceNodes(
  state: EditorState,
  range: Range,
  contents: readonly NodeContent[],
): EditorState {
  const baseNodeIndex = range.start === range.end ? state.activeNodeIndex : range.start;
  const baseDepth = getNode(state.nodes, baseNodeIndex).depth;

  const newNodes = contents.map(({ depth, text }, i): NoteNode => ({
    id: state.nextNodeId + i,
    depth: baseDepth + depth,
    text,
  }));
  const nodes = state.nodes.toSpliced(range.start, range.end - range.start, ...newNodes);
  const activeNodeIndex = range.start + newNodes.length - 1;

  return {
    nodes,
    activeNodeIndex,
    selection: createCursor(getNode(nodes, activeNodeIndex).text.length),
    nextNodeId: state.nextNodeId + newNodes.length,
  };
}
