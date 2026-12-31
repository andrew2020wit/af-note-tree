import {
  createCursor,
  type EditorState,
  getActiveNode,
  getSelectedNodeRange,
  getTextRange,
  isTypingBold,
} from './editor-state';
import {
  createInsertedText,
  type FormattedText,
  isBoldAtCursor,
  isRangeBold,
  joinTexts,
  type Range,
  replaceRange,
  setRangeBold,
  sliceText,
} from './formatted-text';
import { replaceForbiddenCharacters } from './note-format';
import {
  findParentIndex,
  findPreviousSiblingIndex,
  findSubtreeEnd,
  getNode,
  hasChildren,
  type NoteNode,
  setNodeText,
  shiftDepth,
} from './note-node';
import { findPreviousVisibleNodeIndex } from './note-visibility';
import { activateNode, selectText } from './navigation-commands';

/**
 * Sets the text of the active node together with the selection in the new text. The browser gives
 * only the whole text after the user has typed something, so the format has to be found out: the
 * rest of the text keeps its own, and the new part looks like the text around it. It belongs to a
 * link only when it is inside it, so that the user can go on typing after a link.
 */
export function changeText(
  state: EditorState,
  text: string,
  anchorOffset: number,
  focusOffset = anchorOffset,
): EditorState {
  const activeNode = getActiveNode(state);
  const allowedText = replaceForbiddenCharacters(text);

  if (activeNode.text === allowedText) {
    return selectText(state, anchorOffset, focusOffset);
  }

  const { selection } = state;
  const range = findChangedRange(activeNode.text, allowedText, Math.max(anchorOffset, focusOffset));
  const newEnd = range.end + allowedText.length - activeNode.text.length;
  const isLikePreviousText =
    range.start < range.end
      ? isRangeBold(activeNode, { start: range.start, end: range.start + 1 })
      : isBoldAtCursor(activeNode, range.start);
  const isBold =
    (selection.kind === 'text' ? selection.isTypingBold : undefined) ?? isLikePreviousText;
  const newPart = createInsertedText(
    activeNode,
    range,
    allowedText.slice(range.start, newEnd),
    isBold,
  );

  return setActiveText(state, replaceRange(activeNode, range, newPart), anchorOffset, focusOffset);
}

function setActiveText(
  state: EditorState,
  formattedText: FormattedText,
  anchorOffset: number,
  focusOffset = anchorOffset,
): EditorState {
  const activeNode = setNodeText(getActiveNode(state), {
    ...formattedText,
    text: replaceForbiddenCharacters(formattedText.text),
  });
  const nodes = state.nodes.with(state.activeNodeIndex, activeNode);

  return selectText({ ...state, nodes }, anchorOffset, focusOffset);
}

/**
 * The part of the previous text that was replaced. The cursor is after the new part. This tells
 * which of several equal letters is the new one.
 */
function findChangedRange(previousText: string, text: string, cursorOffset: number): Range {
  const longestSameEnd = Math.min(previousText.length, text.length - cursorOffset);
  let sameEndLength = 0;

  while (
    sameEndLength < longestSameEnd &&
    previousText.at(-1 - sameEndLength) === text.at(-1 - sameEndLength)
  ) {
    sameEndLength++;
  }

  const longestSameStart = Math.min(previousText.length, text.length) - sameEndLength;
  let start = 0;

  while (start < longestSameStart && previousText[start] === text[start]) {
    start++;
  }

  return { start, end: previousText.length - sameEndLength };
}

/** Puts the text instead of the selected one. The cursor goes to its end. */
export function replaceSelectedText(state: EditorState, replacement: FormattedText): EditorState {
  if (state.selection.kind === 'nodes') {
    return state;
  }

  const range = getTextRange(state.selection);

  if (range.start === range.end && replacement.text === '') {
    return state;
  }

  return setActiveText(
    state,
    replaceRange(getActiveNode(state), range, replacement),
    range.start + replacement.text.length,
  );
}

/**
 * Ctrl+B: makes the selection bold, or not bold when all of it is bold already. Without a
 * selection, chooses the format of the text that is going to be typed.
 */
export function toggleBold(state: EditorState): EditorState {
  const { nodes, activeNodeIndex, selection } = state;

  if (selection.kind === 'nodes') {
    return toggleBoldNodes(state);
  }

  const activeNode = getActiveNode(state);
  const range = getTextRange(selection);

  if (range.start === range.end) {
    return { ...state, selection: { ...selection, isTypingBold: !isTypingBold(state) } };
  }

  const formattedText = setRangeBold(activeNode, range, !isRangeBold(activeNode, range));

  return { ...state, nodes: nodes.with(activeNodeIndex, setNodeText(activeNode, formattedText)) };
}

function toggleBoldNodes(state: EditorState): EditorState {
  const { start, end } = getSelectedNodeRange(state);
  const selectedNodes = state.nodes.slice(start, end);
  const nodesWithText = selectedNodes.filter((node) => node.text !== '');

  if (nodesWithText.length === 0) {
    return state;
  }

  const isBold = !nodesWithText.every((node) =>
    isRangeBold(node, { start: 0, end: node.text.length }),
  );
  const changedNodes = selectedNodes.map((node) =>
    setNodeText(node, setRangeBold(node, { start: 0, end: node.text.length }, isBold)),
  );

  return { ...state, nodes: state.nodes.toSpliced(start, end - start, ...changedNodes) };
}

/**
 * Enter: adds an empty node or splits the active one, depending on the cursor position. When the
 * active node has children, the new node becomes the first of them.
 */
export function splitNode(state: EditorState): EditorState {
  return splitActiveNode(state, hasChildren(state.nodes, state.activeNodeIndex));
}

/** Shift+Enter: the same, but the new node is always a sibling. */
export function splitNodeIntoSiblings(state: EditorState): EditorState {
  return splitActiveNode(state, false);
}

function splitActiveNode(state: EditorState, isNewNodeChild: boolean): EditorState {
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
  const textBefore = sliceText(activeNode, 0, start);
  const textAfter = sliceText(activeNode, end);
  const isAtStart = textBefore.text.trim() === '';
  const isAtEnd = textAfter.text.trim() === '';

  if (isAtStart && isAtEnd && !isEmpty) {
    return deleteSelection(state);
  }

  if (isAtEnd || (isNewNodeChild && !isAtStart)) {
    const newNodeIndex = isNewNodeChild
      ? activeNodeIndex + 1
      : findSubtreeEnd(nodes, activeNodeIndex);
    const newNode: NoteNode = {
      id: nextNodeId,
      depth: isNewNodeChild ? depth + 1 : depth,
      ...(isAtEnd ? { text: '' } : textAfter),
    };

    return {
      ...state,
      nodes: nodes
        .with(activeNodeIndex, setNodeText(activeNode, textBefore))
        .toSpliced(newNodeIndex, 0, newNode),
      activeNodeIndex: newNodeIndex,
      selection: createCursor(0),
      nextNodeId: nextNodeId + 1,
    };
  }

  // Children follow the second part, because they stay right after it in the list.
  const firstNode: NoteNode = isAtStart
    ? { id: nextNodeId, depth, text: '' }
    : setNodeText(activeNode, textBefore);
  const secondNode: NoteNode = isAtStart
    ? setNodeText(activeNode, textAfter)
    : { id: nextNodeId, depth, ...textAfter };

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
      .with(targetNodeIndex, setNodeText(targetNode, joinTexts(targetNode, sourceNode))),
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
  return state.selection.kind === 'nodes'
    ? deleteSelectedNodes(state)
    : replaceSelectedText(state, { text: '' });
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
