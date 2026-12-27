import { findParentIndex, type NoteNode } from './note-node';

/**
 * Indexes of the nodes to display, in display order.
 *
 * In focus mode these are the active node, its children and siblings, all its ancestors
 * and their siblings. In other words, a node is visible when it is at the top level or
 * its parent is the active node or one of the ancestors.
 */
export function findVisibleNodeIndexes(
  nodes: readonly NoteNode[],
  activeNodeIndex: number,
  isFocusModeOn: boolean,
): number[] {
  const nodeIndexes = nodes.map((_node, i) => i);

  if (!isFocusModeOn) {
    return nodeIndexes;
  }

  const expandedNodeIndexes = new Set<number | null>([null]);
  let expandedNodeIndex: number | null = activeNodeIndex;

  while (expandedNodeIndex !== null) {
    expandedNodeIndexes.add(expandedNodeIndex);
    expandedNodeIndex = findParentIndex(nodes, expandedNodeIndex);
  }

  // Parents of the node being visited, from the top level down.
  const parentIndexes: number[] = [];

  return nodeIndexes.filter((nodeIndex) => {
    const depth = nodes[nodeIndex]?.depth ?? 0;
    parentIndexes.length = depth;
    const parentIndex = parentIndexes.at(-1) ?? null;
    parentIndexes.push(nodeIndex);

    return expandedNodeIndexes.has(parentIndex);
  });
}

export function findPreviousVisibleNodeIndex(
  nodes: readonly NoteNode[],
  activeNodeIndex: number,
  isFocusModeOn: boolean,
): number | null {
  const visibleNodeIndexes = findVisibleNodeIndexes(nodes, activeNodeIndex, isFocusModeOn);

  return visibleNodeIndexes.findLast((nodeIndex) => nodeIndex < activeNodeIndex) ?? null;
}

export function findNextVisibleNodeIndex(
  nodes: readonly NoteNode[],
  activeNodeIndex: number,
  isFocusModeOn: boolean,
): number | null {
  const visibleNodeIndexes = findVisibleNodeIndexes(nodes, activeNodeIndex, isFocusModeOn);

  return visibleNodeIndexes.find((nodeIndex) => nodeIndex > activeNodeIndex) ?? null;
}
