import { describe, expect, it } from 'vitest';

import { getSelectionText, pasteText } from './clipboard-commands';
import {
  deleteSelection,
  indentNodes,
  mergeWithNextNode,
  mergeWithPreviousNode,
  outdentNodes,
  splitNode,
  splitNodeIntoSiblings,
} from './editing-commands';
import { createEditorState, findRememberedNodeIndex } from './editor-state';
import {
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
} from './navigation-commands';
import type { EditorCommand } from './note-editor';
import { createEditor, describeState } from './testing/editor-notation';

function run(lines: string[], ...commands: EditorCommand[]): string[] {
  const noteEditor = createEditor(...lines);

  for (const command of commands) {
    noteEditor.execute(command);
  }

  return describeState(noteEditor.state);
}

const mergeWithPrevious: EditorCommand = (state) => mergeWithPreviousNode(state, false);
const mergeInFocusMode: EditorCommand = (state) => mergeWithPreviousNode(state, true);

function selectTo(nodeIndex: number): EditorCommand {
  return (state) => selectNodes(state, nodeIndex);
}

function paste(...lines: string[]): EditorCommand {
  return (state) => pasteText(state, lines.join('\n'));
}

describe('createEditorState', () => {
  it('opens an empty note with one empty active node', () => {
    expect(describeState(createEditorState(''))).toEqual(['|']);
  });

  it('restores the active node, or uses the first one', () => {
    expect(describeState(createEditorState('A\nB', 1))).toEqual(['A', 'B|']);
    expect(describeState(createEditorState('A\nB', 5))).toEqual(['A|', 'B']);
    expect(describeState(createEditorState('A\nB', -1))).toEqual(['A|', 'B']);
  });
});

describe('splitNode', () => {
  it('adds the next sibling when the cursor is at the end', () => {
    expect(run(['A', '\tA1|', 'B'], splitNode)).toEqual(['A', '\tA1', '\t|', 'B']);
  });

  it('adds the first child at the end of a node with children', () => {
    expect(run(['A|', '\tA1', '\t\tA1a', 'B'], splitNode)).toEqual([
      'A',
      '\t|',
      '\tA1',
      '\t\tA1a',
      'B',
    ]);
  });

  it('splits a node without children into siblings', () => {
    expect(run(['A', '\tone| two', 'B'], splitNode)).toEqual(['A', '\tone', '\t| two', 'B']);
  });

  it('moves the rest of a node with children to its new first child', () => {
    expect(run(['A', '\tone| two', '\t\tC'], splitNode, moveToParent)).toEqual([
      'A',
      '\tone|',
      '\t\ttwo',
      '\t\tC',
    ]);
  });

  it('adds an empty node above when the cursor is at the start', () => {
    expect(run(['A', '|B', '\tB1'], splitNode)).toEqual(['A', '|', 'B', '\tB1']);
  });

  it('replaces the selected text', () => {
    expect(run(['one| two |three'], splitNode)).toEqual(['one', '|three']);
    expect(run(['one| two |three', '\tA'], splitNode)).toEqual(['one', '\t|three', '\tA']);
    expect(run(['|all|', '\tA'], splitNode)).toEqual(['|', '\tA']);
  });

  it('does nothing in an empty node without children', () => {
    expect(run(['A', '|', 'B'], splitNode)).toEqual(['A', '|', 'B']);
  });

  it('adds the first child to an empty node with children', () => {
    expect(run(['|', '\tA'], splitNode)).toEqual(['', '\t|', '\tA']);
  });

  it('does nothing while whole nodes are selected', () => {
    expect(run(['A|', '\tA1', 'B'], selectTo(0), splitNode)).toEqual(['>A', '\tA1', 'B']);
  });
});

describe('splitNodeIntoSiblings', () => {
  it('adds the next sibling after the subtree when the cursor is at the end', () => {
    expect(run(['A|', '\tA1', 'B'], splitNodeIntoSiblings)).toEqual(['A', '\tA1', '|', 'B']);
    expect(run(['|', '\tA'], splitNodeIntoSiblings)).toEqual(['', '\tA', '|']);
  });

  it('splits in the middle, and children go to the second part', () => {
    expect(run(['A', '\tone| two', '\t\tC'], splitNodeIntoSiblings, moveToParent)).toEqual([
      'A|',
      '\tone',
      '\ttwo',
      '\t\tC',
    ]);
  });

  it('adds an empty node above when the cursor is at the start', () => {
    expect(run(['A', '|B', '\tB1'], splitNodeIntoSiblings)).toEqual(['A', '|', 'B', '\tB1']);
  });

  it('does nothing in an empty node without children', () => {
    expect(run(['A', '|', 'B'], splitNodeIntoSiblings)).toEqual(['A', '|', 'B']);
  });
});

describe('mergeWithPreviousNode', () => {
  it('joins the previous sibling', () => {
    expect(run(['A', '|B', '\tB1', 'C'], mergeWithPrevious)).toEqual(['A|B', '\tB1', 'C']);
  });

  it('joins a deeper node and moves children under it', () => {
    expect(run(['A', '\tA1', '\t\tA1a', '|B', '\tB1', '\t\tB1a'], mergeWithPrevious)).toEqual([
      'A',
      '\tA1',
      '\t\tA1a|B',
      '\t\t\tB1',
      '\t\t\t\tB1a',
    ]);
  });

  it('joins the parent and keeps the order of lines', () => {
    expect(run(['A', '\t|B', '\t\tB1', '\tC'], mergeWithPrevious)).toEqual(['A|B', '\tB1', '\tC']);
  });

  it('joins the visible sibling in focus mode', () => {
    expect(run(['A', '\tA1', '|B', '\tB1'], mergeInFocusMode)).toEqual(['A|B', '\tA1', '\tB1']);
  });

  it('does nothing in the first node', () => {
    expect(run(['|A', 'B'], mergeWithPrevious)).toEqual(['|A', 'B']);
  });
});

describe('mergeWithNextNode', () => {
  it('joins the next sibling with its children', () => {
    expect(run(['A|', 'B', '\tB1', 'C'], mergeWithNextNode)).toEqual(['A|B', '\tB1', 'C']);
  });

  it('joins the first child and keeps the order of lines', () => {
    expect(run(['A|', '\tB', '\t\tB1', '\tC'], mergeWithNextNode)).toEqual(['A|B', '\tB1', '\tC']);
  });

  it('joins a node of a higher level', () => {
    expect(run(['A', '\tA1|', 'B', '\tB1', 'C'], mergeWithNextNode)).toEqual([
      'A',
      '\tA1|B',
      '\t\tB1',
      'C',
    ]);
  });

  it('does nothing in the last node', () => {
    expect(run(['A', 'B|'], mergeWithNextNode)).toEqual(['A', 'B|']);
  });
});

describe('indentNodes', () => {
  it('moves the node with its subtree under the previous sibling', () => {
    expect(run(['A', '\tA1', 'B|', '\tB1'], indentNodes)).toEqual(['A', '\tA1', '\tB|', '\t\tB1']);
  });

  it('does nothing without a previous sibling', () => {
    expect(run(['A', '\tA1|'], indentNodes)).toEqual(['A', '\tA1|']);
    expect(run(['A|'], indentNodes)).toEqual(['A|']);
  });

  it('moves all selected nodes', () => {
    expect(run(['A', 'B|', 'C'], selectTo(2), indentNodes)).toEqual(['A', '\t>B', '\t>C']);
  });
});

describe('outdentNodes', () => {
  it('reverses indentNodes', () => {
    const lines = ['A', '\tA1', 'B|', '\tB1', 'C'];

    expect(run(lines, indentNodes, outdentNodes)).toEqual(lines);
  });

  it('moves the node after its parent and leaves its siblings there', () => {
    expect(run(['A', '\tB|', '\t\tB1', '\tC', 'D'], outdentNodes)).toEqual([
      'A',
      '\tC',
      'B|',
      '\tB1',
      'D',
    ]);
  });

  it('does nothing at the top level', () => {
    expect(run(['A', 'B|'], outdentNodes)).toEqual(['A', 'B|']);
  });

  it('moves selected siblings together', () => {
    expect(run(['A', '\tB', '\tC|', '\tD'], selectTo(1), outdentNodes)).toEqual([
      'A',
      '\tD',
      '>B',
      '>C',
    ]);
  });

  it('does nothing for nodes of different parents', () => {
    expect(run(['A', '\tB|', 'C'], selectTo(2), outdentNodes)).toEqual(['A', '\t>B', '>C']);
  });
});

describe('deleteSelection', () => {
  it('deletes the selected text', () => {
    expect(run(['one| two|'], deleteSelection)).toEqual(['one|']);
  });

  it('deletes nodes with their subtrees and activates the next sibling', () => {
    expect(run(['A|', '\tA1', 'B'], selectTo(0), deleteSelection)).toEqual(['|B']);
  });

  it('activates the previous sibling, then the parent', () => {
    expect(run(['A', '\tA1', 'B|'], selectTo(2), deleteSelection)).toEqual(['A|', '\tA1']);
    expect(run(['A', '\tA1|', 'B'], selectTo(1), deleteSelection)).toEqual(['A|', 'B']);
  });

  it('leaves one empty node', () => {
    expect(run(['A|', 'B'], selectTo(1), deleteSelection)).toEqual(['|']);
  });

  it('selects the whole subtree of a node above the active one', () => {
    expect(run(['A', '\tA1|', '\tA2', 'B'], selectTo(0), deleteSelection)).toEqual(['|B']);
  });
});

describe('automatic cleanup', () => {
  it('trims the node and removes it when it is empty', () => {
    expect(run(['A', '|', 'B'], (state) => activateNode(state, 2))).toEqual(['A', 'B|']);
    expect(run(['A |x|', 'B'], deleteSelection, moveToNextSibling)).toEqual(['A', 'B|']);
  });

  it('keeps an empty node until its last child is gone', () => {
    const lines = ['|A|', '\tB', 'C'];

    expect(run(lines, deleteSelection, moveToFirstChild)).toEqual(['', '\tB|', 'C']);
    expect(run(lines, deleteSelection, moveToFirstChild, outdentNodes)).toEqual(['B|', 'C']);
  });
});

describe('navigation', () => {
  const lines = ['A', '\tA1', '\tA2|', '\t\tA2a', '\tA3', 'B'];

  it('moves between siblings, the parent and the first child', () => {
    expect(run(lines, moveToPreviousSibling)[1]).toBe('\tA1|');
    expect(run(lines, moveToNextSibling)[4]).toBe('\tA3|');
    expect(run(lines, moveToParent)[0]).toBe('A|');
    expect(run(lines, moveToFirstChild)[3]).toBe('\t\tA2a|');
  });

  it('stays in place when there is nowhere to go', () => {
    expect(run(['A|', '\tA1'], moveToPreviousSibling)).toEqual(['A|', '\tA1']);
    expect(run(['A|', '\tA1'], moveToNextSibling)).toEqual(['A|', '\tA1']);
    expect(run(['A|', '\tA1'], moveToParent)).toEqual(['A|', '\tA1']);
    expect(run(['A', '\tA1|'], moveToNextSibling, moveToFirstChild)).toEqual(['A', '\tA1|']);
  });

  it('moves by visible nodes', () => {
    expect(run(lines, (state) => moveToNextVisibleNode(state, false, 1))[3]).toBe('\t\tA|2a');
    expect(run(['A', '\tA1', 'B|'], (state) => moveToPreviousVisibleNode(state, false))).toEqual([
      'A',
      '\tA1|',
      'B',
    ]);
    expect(run(['A', '\tA1', 'B|'], (state) => moveToPreviousVisibleNode(state, true))).toEqual([
      'A|',
      '\tA1',
      'B',
    ]);
  });
});

describe('node selection', () => {
  const extendUp: EditorCommand = (state) => extendNodeSelectionUp(state, false);
  const extendDown: EditorCommand = (state) => extendNodeSelectionDown(state, false);

  it('grows and shrinks below the active node', () => {
    const lines = ['A', 'B|', 'C', '\tD', 'E'];

    expect(run(lines, extendDown)).toEqual(['A', '>B', '>C', '\tD', 'E']);
    // The subtree of C is already selected, so the next node is E.
    expect(run(lines, extendDown, extendDown)).toEqual(['A', '>B', '>C', '\t>D', '>E']);
    expect(run(lines, extendDown, extendDown, extendUp)).toEqual(['A', '>B', '>C', '\t>D', 'E']);
    expect(run(lines, extendDown, extendUp)).toEqual(['A', '>B', 'C', '\tD', 'E']);
    expect(run(lines, extendDown, extendUp, extendUp)).toEqual(['>A', '>B', 'C', '\tD', 'E']);
  });

  it('selects the subtree of the active node first', () => {
    const lines = ['A', 'B|', '\tC', 'D'];

    expect(run(lines, extendDown, extendDown)).toEqual(['A', '>B', '\t>C', '>D']);
    expect(run(lines, extendDown, extendUp)).toEqual(['>A', '>B', '\tC', 'D']);
  });

  it('grows and shrinks above the active node', () => {
    const lines = ['A', 'B', 'C|'];

    expect(run(lines, extendUp, extendUp, extendUp)).toEqual(['>A', '>B', '>C']);
    expect(run(lines, extendUp, extendUp, extendDown)).toEqual(['A', '>B', '>C']);
    expect(run(lines, extendUp, extendDown, extendDown)).toEqual(['A', 'B', '>C']);
  });

  it('skips hidden nodes in focus mode', () => {
    const extendInFocusMode: EditorCommand = (state) => extendNodeSelectionDown(state, true);

    expect(run(['A|', 'B', '\tC', 'D'], extendInFocusMode, extendInFocusMode)).toEqual([
      '>A',
      '>B',
      '\t>C',
      '>D',
    ]);
  });

  it('leaves the cursor at the start or at the end', () => {
    const moveToEnd: EditorCommand = (state) => moveToSelectionEnd(state, false);

    expect(run(['A', 'B', '\tC', 'D|'], selectTo(1), moveToSelectionStart)).toEqual([
      'A',
      '|B',
      '\tC',
      'D',
    ]);
    expect(run(['A|', 'B', '\tC', 'D'], selectTo(1), moveToEnd)).toEqual(['A', 'B', '\tC|', 'D']);
  });

  it('selects all nodes, even when the last one is removed by cleanup', () => {
    expect(run(['A', 'B|'], selectAllNodes)).toEqual(['>A', '>B']);
    expect(run(['A', 'B|'], splitNode, selectAllNodes)).toEqual(['>A', '>B']);
  });
});

describe('findRememberedNodeIndex', () => {
  it('uses the node above an empty node, which is not saved', () => {
    const noteEditor = createEditor('A', 'B|');
    expect(findRememberedNodeIndex(noteEditor.state)).toBe(1);

    noteEditor.execute(splitNode);
    expect(describeState(noteEditor.state)).toEqual(['A', 'B', '|']);
    expect(findRememberedNodeIndex(noteEditor.state)).toBe(1);
    expect(findRememberedNodeIndex(createEditorState(''))).toBe(0);
  });
});

describe('clipboard', () => {
  it('copies text and whole nodes', () => {
    expect(getSelectionText(createEditor('one| two|').state)).toBe(' two');

    const noteEditor = createEditor('A', '\tB|', '\t\tB1', '\tC');
    noteEditor.execute(selectTo(1));

    expect(getSelectionText(noteEditor.state)).toBe('B\n\tB1');
  });

  it('pastes a single line into the text', () => {
    expect(run(['A|x|B'], paste('one\ttwo'))).toEqual(['Aone two|B']);
    expect(run(['A|B'], paste('one', ''))).toEqual(['Aone|B']);
    expect(run(['A|B'], paste('', ''))).toEqual(['A|B']);
  });

  it('pastes several lines as nodes after the active subtree', () => {
    expect(run(['A', '\tB|', '\t\tB1', 'C'], paste('X', '\tX1'))).toEqual([
      'A',
      '\tB',
      '\t\tB1',
      '\tX',
      '\t\tX1|',
      'C',
    ]);
  });

  it('replaces an empty node and selected nodes', () => {
    expect(run(['A', '\t|', 'C'], paste('X', 'Y'))).toEqual(['A', '\tX', '\tY|', 'C']);
    expect(run(['A|', '\tA1', 'B'], selectTo(0), paste('X'))).toEqual(['X|', 'B']);
  });

  it('keeps nodes when there is nothing to paste', () => {
    expect(run(['A|', 'B'], selectTo(0), paste(''))).toEqual(['>A', 'B']);
  });
});
