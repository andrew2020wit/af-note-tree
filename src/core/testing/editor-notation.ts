import type { EditorState } from '../editor-state';
import { NoteEditor } from '../note-editor';
import { parseNodes } from '../note-format';

/**
 * Creates an editor from lines with one tab per level. `|` marks the cursor, and two marks
 * in the same line select the text between them.
 */
export function createEditor(...lines: string[]): NoteEditor {
  const contents = parseNodes(lines.join('\n'));
  const activeNodeIndex = contents.findIndex((content) => content.text.includes('|'));
  const activeText = contents[activeNodeIndex]?.text;

  if (activeText === undefined) {
    throw new Error('Mark the cursor with "|"');
  }

  const anchorOffset = activeText.indexOf('|');
  const focusOffset = activeText.replace('|', '').indexOf('|');

  return new NoteEditor({
    nodes: contents.map(({ depth, text }, i) => ({
      id: i,
      depth,
      text: text.replaceAll('|', ''),
    })),
    activeNodeIndex,
    selection: {
      kind: 'text',
      anchorOffset,
      focusOffset: focusOffset === -1 ? anchorOffset : focusOffset,
    },
    nextNodeId: contents.length,
  });
}

/** The reverse of `createEditor`. Nodes covered by a node selection are marked with `>`. */
export function describeState(state: EditorState): string[] {
  return state.nodes.map(({ depth, text }, i) => {
    let markedText = text;

    if (state.selection.kind === 'nodes') {
      const boundaries = [state.activeNodeIndex, state.selection.focusNodeIndex];
      const isSelected = i >= Math.min(...boundaries) && i <= Math.max(...boundaries);
      markedText = isSelected ? `>${text}` : text;
    } else if (i === state.activeNodeIndex) {
      const offsets = new Set([state.selection.anchorOffset, state.selection.focusOffset]);

      for (const offset of [...offsets].sort((first, second) => second - first)) {
        markedText = `${markedText.slice(0, offset)}|${markedText.slice(offset)}`;
      }
    }

    return '\t'.repeat(depth) + markedText;
  });
}
