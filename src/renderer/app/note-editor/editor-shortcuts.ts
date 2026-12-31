import {
  activateNode,
  deleteSelection,
  type EditorCommand,
  type EditorState,
  extendNodeSelectionDown,
  extendNodeSelectionUp,
  getActiveNode,
  indentNodes,
  mergeWithNextNode,
  mergeWithPreviousNode,
  moveToFirstChild,
  moveToNextSibling,
  moveToNextVisibleNode,
  moveToParent,
  moveToPreviousSibling,
  moveToPreviousVisibleNode,
  moveToSelectionEnd,
  moveToSelectionStart,
  outdentNodes,
  selectAllNodes,
  selectNodes,
  selectText,
  splitNode,
  splitNodeIntoSiblings,
  type TextSelection,
  toggleBold,
  unlinkSelection,
} from '../../../core';

/** A command that may depend on which nodes are visible. */
export type VisibilityCommand = (state: EditorState, isFocusModeOn: boolean) => EditorState;

/** Keys that work the same with selected text and with selected nodes. */
const commonCommands: Partial<Record<string, EditorCommand>> = {
  Enter: splitNode,
  'Shift+Enter': splitNodeIntoSiblings,
  'Alt+ArrowUp': moveToPreviousSibling,
  'Alt+ArrowDown': moveToNextSibling,
  'Alt+ArrowLeft': moveToParent,
  'Alt+ArrowRight': moveToFirstChild,
  'Ctrl+Home': (state) => activateNode(state, 0, 0),
  'Ctrl+End': (state) => activateNode(state, state.nodes.length - 1),
  'Ctrl+A': selectAll,
  'Ctrl+B': toggleBold,
  'Ctrl+Shift+K': unlinkSelection,
};

const nodeSelectionCommands: Partial<Record<string, VisibilityCommand>> = {
  // Typing does nothing, but the browser would scroll the note by a page.
  ' ': (state) => state,
  'Shift+ ': (state) => state,
  Tab: indentNodes,
  'Shift+Tab': outdentNodes,
  Backspace: deleteSelection,
  'Ctrl+Backspace': deleteSelection,
  Delete: deleteSelection,
  'Ctrl+Delete': deleteSelection,
  Escape: (state) => activateNode(state, state.activeNodeIndex),
  ArrowUp: moveToSelectionStart,
  ArrowLeft: moveToSelectionStart,
  Home: moveToSelectionStart,
  PageUp: moveToSelectionStart,
  ArrowDown: moveToSelectionEnd,
  ArrowRight: moveToSelectionEnd,
  End: moveToSelectionEnd,
  PageDown: moveToSelectionEnd,
  'Shift+ArrowUp': extendNodeSelectionUp,
  'Shift+ArrowLeft': extendNodeSelectionUp,
  'Ctrl+Shift+ArrowUp': extendNodeSelectionUp,
  'Ctrl+Shift+ArrowLeft': extendNodeSelectionUp,
  'Shift+ArrowDown': extendNodeSelectionDown,
  'Shift+ArrowRight': extendNodeSelectionDown,
  'Ctrl+Shift+ArrowDown': extendNodeSelectionDown,
  'Ctrl+Shift+ArrowRight': extendNodeSelectionDown,
  'Ctrl+Shift+Home': (state) => selectNodes(state, 0),
  'Ctrl+Shift+End': (state) => selectNodes(state, state.nodes.length - 1),
};

/**
 * The command of the pressed keys, see `getShortcut`. Returns `null` for other keys, and for
 * those that work inside the text, for example Backspace or Tab in the middle of it.
 */
export function findShortcutCommand(
  state: EditorState,
  shortcut: string,
): VisibilityCommand | null {
  const { selection } = state;

  return (
    commonCommands[shortcut] ??
    (selection.kind === 'nodes'
      ? nodeSelectionCommands[shortcut]
      : findTextEdgeCommand(state, selection, shortcut)) ??
    null
  );
}

/** Keys that work with nodes instead of the text when the cursor is at its start or end. */
function findTextEdgeCommand(
  state: EditorState,
  { anchorOffset, focusOffset }: TextSelection,
  shortcut: string,
): VisibilityCommand | null {
  const isCollapsed = anchorOffset === focusOffset;
  const isAtStart = focusOffset === 0;
  const isAtEnd = focusOffset === getActiveNode(state).text.length;

  switch (shortcut) {
    case 'Tab':
      return isAtStart && isCollapsed ? indentNodes : null;
    case 'Shift+Tab':
      return isAtStart && isCollapsed ? outdentNodes : null;
    case 'Backspace':
    case 'Shift+Backspace':
    case 'Ctrl+Backspace':
      return isAtStart && isCollapsed ? mergeWithPreviousNode : null;
    case 'Delete':
    case 'Ctrl+Delete':
      return isAtEnd && isCollapsed ? mergeWithNextNode : null;
    case 'ArrowLeft':
    case 'Ctrl+ArrowLeft':
      return isAtStart && isCollapsed ? moveToPreviousVisibleNode : null;
    case 'ArrowRight':
    case 'Ctrl+ArrowRight':
      return isAtEnd && isCollapsed ? moveToStartOfNextNode : null;
    case 'Shift+ArrowLeft':
    case 'Ctrl+Shift+ArrowLeft':
      return isAtStart ? extendNodeSelectionUp : null;
    case 'Shift+ArrowRight':
    case 'Ctrl+Shift+ArrowRight':
      return isAtEnd ? extendNodeSelectionDown : null;
    default:
      return null;
  }
}

function moveToStartOfNextNode(state: EditorState, isFocusModeOn: boolean): EditorState {
  return moveToNextVisibleNode(state, isFocusModeOn, 0);
}

/** First the text of the node, then the whole note. */
function selectAll(state: EditorState): EditorState {
  const { selection } = state;
  const { length } = getActiveNode(state).text;
  const isTextSelected =
    selection.kind === 'nodes' ||
    Math.abs(selection.anchorOffset - selection.focusOffset) === length;

  return isTextSelected ? selectAllNodes(state) : selectText(state, 0, length);
}
