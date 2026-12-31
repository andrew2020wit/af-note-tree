import type { FormattedText } from './formatted-text';

/**
 * A note is a flat list of nodes in display order. The tree is defined by depth: the
 * parent of a node is the closest previous node with a smaller depth.
 *
 * In a valid list the first node has depth 0 and no node is more than one level deeper
 * than the node before it.
 */
export interface NodeContent extends FormattedText {
  readonly depth: number;
}

export interface NoteNode extends NodeContent {
  /** Identifies the node while the note is open. It is not saved. */
  readonly id: number;
}

export function getNode<Content extends NodeContent>(
  nodes: readonly Content[],
  nodeIndex: number,
): Content {
  const node = nodes[nodeIndex];

  if (!node) {
    throw new RangeError(`There is no node with index ${nodeIndex}`);
  }

  return node;
}

export function setNodeText({ id, depth }: NoteNode, formattedText: FormattedText): NoteNode {
  const { text, boldRanges, links } = formattedText;

  return { id, depth, text, ...(boldRanges && { boldRanges }), ...(links && { links }) };
}

/** Index after the last descendant of the node. */
export function findSubtreeEnd(nodes: readonly NoteNode[], nodeIndex: number): number {
  const { depth } = getNode(nodes, nodeIndex);
  const end = nodes.findIndex((node, i) => i > nodeIndex && node.depth <= depth);

  return end === -1 ? nodes.length : end;
}

export function hasChildren(nodes: readonly NoteNode[], nodeIndex: number): boolean {
  return findFirstChildIndex(nodes, nodeIndex) !== null;
}

export function findFirstChildIndex(nodes: readonly NoteNode[], nodeIndex: number): number | null {
  const { depth } = getNode(nodes, nodeIndex);
  const nextNode = nodes[nodeIndex + 1];

  return nextNode && nextNode.depth > depth ? nodeIndex + 1 : null;
}

export function findParentIndex(nodes: readonly NodeContent[], nodeIndex: number): number | null {
  const { depth } = getNode(nodes, nodeIndex);
  const parentIndex = nodes.findLastIndex((node, i) => i < nodeIndex && node.depth < depth);

  return parentIndex === -1 ? null : parentIndex;
}

export function findPreviousSiblingIndex(
  nodes: readonly NoteNode[],
  nodeIndex: number,
): number | null {
  const { depth } = getNode(nodes, nodeIndex);
  const previousIndex = nodes.findLastIndex((node, i) => i < nodeIndex && node.depth <= depth);

  return nodes[previousIndex]?.depth === depth ? previousIndex : null;
}

export function findNextSiblingIndex(nodes: readonly NoteNode[], nodeIndex: number): number | null {
  const { depth } = getNode(nodes, nodeIndex);
  const nextIndex = findSubtreeEnd(nodes, nodeIndex);

  return nodes[nextIndex]?.depth === depth ? nextIndex : null;
}

/** Shifts the depth of every node in the list. */
export function shiftDepth(nodes: readonly NoteNode[], depthChange: number): NoteNode[] {
  return nodes.map((node) => ({ ...node, depth: node.depth + depthChange }));
}

/**
 * Removes empty nodes without children, including those that lose their last child on
 * the way. `protectedContent` is kept even when it is empty.
 */
export function removeEmptyLeaves<Content extends NodeContent>(
  contents: readonly Content[],
  protectedContent?: Content,
): Content[] {
  const reversedResult: Content[] = [];
  let followingDepth = 0;

  for (const content of contents.toReversed()) {
    const isParent = followingDepth > content.depth;

    if (content.text !== '' || isParent || content === protectedContent) {
      reversedResult.push(content);
      followingDepth = content.depth;
    }
  }

  return reversedResult.reverse();
}
