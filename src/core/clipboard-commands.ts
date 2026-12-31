import { deleteSelection, replaceSelectedText } from './editing-commands';
import {
  createCursor,
  type EditorState,
  getActiveNode,
  getSelectedNodeRange,
  getTextRange,
  isTypingBold,
  type TextSelection,
} from './editor-state';
import { createUniformText, type FormattedText, type Range, sliceText } from './formatted-text';
import { parseMarkup, serializeMarkup } from './markup';
import {
  hasLineBreak,
  parseNodes,
  parsePlainNodes,
  serializeNodes,
  serializePlainNodes,
} from './note-format';
import { findSubtreeEnd, getNode, hasChildren, type NodeContent, type NoteNode } from './note-node';

/** The selection for other programs: a line for every node, with tabs for its depth. */
export function getSelectionText(state: EditorState): string {
  return state.selection.kind === 'text'
    ? getSelectedText(state, state.selection).text
    : serializePlainNodes(getSelectedContents(state));
}

/** The selection in the note file format. `null` when it has no format, so its text is enough. */
export function getSelectionMarkup(state: EditorState): string | null {
  if (state.selection.kind === 'text') {
    const selectedText = getSelectedText(state, state.selection);

    return selectedText.boldRanges ? serializeMarkup(selectedText) : null;
  }

  const contents = getSelectedContents(state);

  return contents.some((content) => content.boldRanges) ? serializeNodes(contents) : null;
}

function getSelectedText(state: EditorState, selection: TextSelection): FormattedText {
  const { start, end } = getTextRange(selection);

  return sliceText(getActiveNode(state), start, end);
}

function getSelectedContents(state: EditorState): NodeContent[] {
  const { start, end } = getSelectedNodeRange(state);
  const selectedNodes = state.nodes.slice(start, end);
  const smallestDepth = Math.min(...selectedNodes.map((node) => node.depth));

  return selectedNodes.map((node) => ({ ...node, depth: node.depth - smallestDepth }));
}

/** Pastes the text of another program. Tags are a usual text there. See `pasteContents`. */
export function pasteText(state: EditorState, text: string): EditorState {
  const contents = parsePlainNodes(text);
  const lineText = hasLineBreak(text) ? (contents[0]?.text ?? '') : removeIndentation(text);

  return pasteContents(state, contents, createUniformText(lineText, isTypingBold(state)));
}

/** Pastes what `getSelectionMarkup` has returned, or anything else in the note file format. */
export function pasteMarkup(state: EditorState, markup: string): EditorState {
  const contents = parseNodes(markup);
  const line = hasLineBreak(markup) ? contents[0] : parseMarkup(removeIndentation(markup));

  return pasteContents(state, contents, line ?? { text: '' });
}

function removeIndentation(line: string): string {
  return line.replace(/^\t+/, '');
}

/**
 * Pastes text instead of the selection. A single line goes into the active node, together with the
 * spaces at its ends. Several lines become nodes after the active one, or instead of it when it is
 * empty.
 */
function pasteContents(
  state: EditorState,
  contents: readonly NodeContent[],
  singleLine: FormattedText,
): EditorState {
  if (state.selection.kind === 'nodes') {
    return contents.length === 0
      ? state
      : replaceNodes(state, getSelectedNodeRange(state), contents);
  }

  if (contents.length <= 1) {
    return singleLine.text === '' ? state : replaceSelectedText(state, singleLine);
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

/** Puts new nodes in place of the range. The last of them becomes active. */
function replaceNodes(
  state: EditorState,
  range: Range,
  contents: readonly NodeContent[],
): EditorState {
  const baseNodeIndex = range.start === range.end ? state.activeNodeIndex : range.start;
  const baseDepth = getNode(state.nodes, baseNodeIndex).depth;

  const newNodes = contents.map((content, i): NoteNode => ({
    ...content,
    id: state.nextNodeId + i,
    depth: baseDepth + content.depth,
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
