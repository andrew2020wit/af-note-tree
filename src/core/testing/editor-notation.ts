import type { EditorState } from '../editor-state';
import {
  createInsertedText,
  type FormattedText,
  isRangeBold,
  joinTexts,
  replaceRange,
  sliceText,
} from '../formatted-text';
import { serializeMarkup } from '../markup';
import { NoteEditor } from '../note-editor';
import { parseNodes } from '../note-format';

/**
 * Creates an editor from lines with one tab per level. `|` marks the cursor, and two marks
 * in the same line select the text between them. `<b>` works as in note files.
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
    nodes: contents.map((content, i) => ({
      id: i,
      depth: content.depth,
      ...removeMarks(content),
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
  return state.nodes.map((node, i) => {
    let markedText: FormattedText = node;

    if (state.selection.kind === 'nodes') {
      const boundaries = [state.activeNodeIndex, state.selection.focusNodeIndex];
      const isSelected = i >= Math.min(...boundaries) && i <= Math.max(...boundaries);
      markedText = isSelected ? joinTexts({ text: '>' }, node) : node;
    } else if (i === state.activeNodeIndex) {
      const offsets = new Set([state.selection.anchorOffset, state.selection.focusOffset]);

      for (const offset of [...offsets].sort((first, second) => second - first)) {
        markedText = addMark(markedText, offset);
      }
    }

    return '\t'.repeat(node.depth) + serializeMarkup(markedText);
  });
}

function removeMarks(formattedText: FormattedText): FormattedText {
  const markOffset = formattedText.text.indexOf('|');

  return markOffset === -1
    ? formattedText
    : removeMarks(
        joinTexts(
          sliceText(formattedText, 0, markOffset),
          sliceText(formattedText, markOffset + 1),
        ),
      );
}

/** Inside bold text and links the mark belongs to them, so that it does not split the tags. */
function addMark(formattedText: FormattedText, offset: number): FormattedText {
  const isInsideBold = isRangeBold(formattedText, { start: offset - 1, end: offset + 1 });

  return replaceRange(
    formattedText,
    { start: offset, end: offset },
    createInsertedText(formattedText, { start: offset, end: offset }, '|', isInsideBold),
  );
}
