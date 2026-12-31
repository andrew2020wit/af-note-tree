import { type EditorState, getActiveNode, getTextRange } from './editor-state';
import {
  createFormattedText,
  findLinkAtOffset,
  findLinksInRange,
  type NoteLink,
  type Range,
  setLink,
} from './formatted-text';
import { setNodeText } from './note-node';

/**
 * Ctrl+K: makes the selected text a link to another note of the book. Without a selection, the link
 * at the cursor gets another note.
 */
export function linkSelection(state: EditorState, noteId: string): EditorState {
  const range = findLinkedRange(state);
  const activeNode = getActiveNode(state);

  if (!range) {
    return state;
  }

  const [link, ...otherLinks] = findLinksInRange(activeNode, range);
  const isLinked =
    otherLinks.length === 0 &&
    link?.noteId === noteId &&
    link.start <= range.start &&
    link.end >= range.end;

  if (isLinked) {
    return state;
  }

  const changedNode = setNodeText(activeNode, setLink(activeNode, range, noteId));

  return { ...state, nodes: state.nodes.with(state.activeNodeIndex, changedNode) };
}

/** Whether `linkSelection` has something to work with. */
export function canLinkSelection(state: EditorState): boolean {
  return findLinkedRange(state) !== null;
}

function findLinkedRange(state: EditorState): Range | null {
  if (state.selection.kind === 'nodes') {
    return null;
  }

  const range = getTextRange(state.selection);

  if (range.start === range.end) {
    return findSelectedLinks(state)[0] ?? null;
  }

  // Spaces at the ends of a node are removed, and a link would disappear together with them.
  return getActiveNode(state).text.slice(range.start, range.end).trim() === '' ? null : range;
}

/** Ctrl+Shift+K: the links in the selection or at the cursor become a usual text again. */
export function unlinkSelection(state: EditorState): EditorState {
  const selectedLinks = findSelectedLinks(state);

  if (selectedLinks.length === 0) {
    return state;
  }

  const activeNode = getActiveNode(state);
  const { text, boldRanges = [], links = [] } = activeNode;
  const remainingLinks = links.filter((link) => !selectedLinks.includes(link));
  const changedNode = setNodeText(
    activeNode,
    createFormattedText(text, boldRanges, remainingLinks),
  );

  return { ...state, nodes: state.nodes.with(state.activeNodeIndex, changedNode) };
}

/** Links that the selection touches, or the one at the cursor. */
export function findSelectedLinks(state: EditorState): readonly NoteLink[] {
  if (state.selection.kind === 'nodes') {
    return [];
  }

  const activeNode = getActiveNode(state);
  const range = getTextRange(state.selection);

  if (range.start < range.end) {
    return findLinksInRange(activeNode, range);
  }

  const link = findLinkAtOffset(activeNode, range.start);

  return link ? [link] : [];
}

/** The link of the active node that is the closest to the cursor. */
export function findClosestLink(state: EditorState): NoteLink | null {
  const { selection } = state;

  if (selection.kind === 'nodes') {
    return null;
  }

  const [selectedLink] = findSelectedLinks(state);

  if (selectedLink) {
    return selectedLink;
  }

  const { focusOffset } = selection;
  let closestLink: NoteLink | null = null;
  let smallestDistance = Infinity;

  for (const link of getActiveNode(state).links ?? []) {
    const distance = Math.max(link.start - focusOffset, focusOffset - link.end);

    if (distance < smallestDistance) {
      closestLink = link;
      smallestDistance = distance;
    }
  }

  return closestLink;
}
