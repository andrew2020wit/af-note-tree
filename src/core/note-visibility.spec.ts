import { describe, expect, it } from 'vitest';

import { createEditorState } from './editor-state';
import { findVisibleNodeIndexes } from './note-visibility';

const { nodes } = createEditorState(
  ['A', '\tA1', '\t\tA1a', '\tA2', '\t\tA2a', '\t\t\tA2a1', '\t\tA2b', 'B', '\tB1'].join('\n'),
);

function findVisibleTexts(activeText: string, isFocusModeOn: boolean): string {
  const activeNodeIndex = nodes.findIndex((node) => node.text === activeText);

  return findVisibleNodeIndexes(nodes, activeNodeIndex, isFocusModeOn)
    .map((nodeIndex) => nodes[nodeIndex]?.text)
    .join(' ');
}

describe('findVisibleNodeIndexes', () => {
  it('returns all nodes when focus mode is off', () => {
    expect(findVisibleTexts('A', false)).toBe('A A1 A1a A2 A2a A2a1 A2b B B1');
  });

  it.each([
    ['A', 'A A1 A2 B'],
    ['A2', 'A A1 A2 A2a A2b B'],
    ['A2a', 'A A1 A2 A2a A2a1 A2b B'],
    ['A2b', 'A A1 A2 A2a A2b B'],
    ['B1', 'A B B1'],
  ])('shows the surroundings of %s in focus mode', (activeText, visibleTexts) => {
    expect(findVisibleTexts(activeText, true)).toBe(visibleTexts);
  });
});
