// Editor core: tree model, commands, undo and the note file format.
// Plain TypeScript only: no Angular, Electron, Node.js or DOM.
export { getSelectionMarkup, getSelectionText, pasteMarkup, pasteText } from './clipboard-commands';
export {
  deleteSelection,
  indentNodes,
  mergeWithNextNode,
  mergeWithPreviousNode,
  outdentNodes,
  splitNode,
  splitNodeIntoSiblings,
  toggleBold,
} from './editing-commands';
export {
  createEditorState,
  type EditorState,
  findRememberedNodeIndex,
  getActiveNode,
  getSelectedNodeRange,
  getTextRange,
  isTypingBold,
  type TextSelection,
} from './editor-state';
export { type FormattedText, type NoteLink, type Range, splitIntoSegments } from './formatted-text';
export {
  canLinkSelection,
  findClosestLink,
  findSelectedLinks,
  linkSelection,
  unlinkSelection,
} from './link-commands';
export { hasNoteLinks, removeMarkup } from './markup';
export {
  findNodePlace,
  moveSelectedNodes,
  moveSelectedText,
  type NodePlace,
} from './move-commands';
export {
  activateNode,
  extendNodeSelectionDown,
  extendNodeSelectionUp,
  moveToFirstChild,
  moveToNextSibling,
  moveToNextVisibleNode,
  moveToParent,
  moveToPreviousSibling,
  moveToPreviousVisibleNode,
  moveToSelectionEnd,
  moveToSelectionStart,
  selectAllNodes,
  selectNodes,
  selectText,
} from './navigation-commands';
export { type EditorCommand, NoteEditor } from './note-editor';
export { parseNodes, replaceForbiddenCharacters, serializeNote } from './note-format';
export { findParentIndex, getNode, hasChildren, type NodeContent } from './note-node';
export {
  findNextVisibleNodeIndex,
  findPreviousVisibleNodeIndex,
  findVisibleNodeIndexes,
} from './note-visibility';
export { findLastWord, WordVocabulary } from './word-completion';
