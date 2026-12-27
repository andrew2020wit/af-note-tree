import { describe, expect, it } from 'vitest';

import { getActiveNode } from './editor-state';
import { findNodePlace, moveSelectedNodes, moveSelectedText } from './move-commands';
import { activateNode, selectNodes } from './navigation-commands';
import type { EditorCommand, NoteEditor } from './note-editor';
import { serializeNote } from './note-format';
import { createEditor, describeState } from './testing/editor-notation';

function run(noteEditor: NoteEditor, command: EditorCommand): string[] {
  noteEditor.execute(command);

  return describeState(noteEditor.state);
}

describe('moveSelectedText', () => {
  function moveText(lines: string[], nodeIndex: number, offset: number): string[] {
    return run(createEditor(...lines), (state) => moveSelectedText(state, nodeIndex, offset));
  }

  it('moves text to another node and keeps it selected', () => {
    expect(moveText(['one |two |three', 'four'], 1, 0)).toEqual(['one three', '|two |four']);
    expect(moveText(['A', '\tone |two|'], 0, 1)).toEqual(['A|two|', '\tone']);
  });

  it('moves text inside its node in both directions', () => {
    expect(moveText(['|one |two three'], 0, 8)).toEqual(['two |one |three']);
    expect(moveText(['one two |three|'], 0, 0)).toEqual(['|three|one two ']);
    expect(moveText(['|one| two'], 0, 7)).toEqual([' two|one|']);
  });

  it('does nothing in the selected text itself and without a selection', () => {
    for (const offset of [4, 5, 7]) {
      const noteEditor = createEditor('one |two| three');
      noteEditor.execute((state) => moveSelectedText(state, 0, offset));
      expect(noteEditor.canUndo).toBe(false);
    }

    expect(moveText(['on|e', 'two'], 1, 0)).toEqual(['on|e', 'two']);
  });

  it('removes a node that has given all its text, but not one with children', () => {
    expect(moveText(['A', '|B|', 'C'], 2, 1)).toEqual(['A', 'C|B|']);
    expect(moveText(['|A|', '\tB'], 1, 0)).toEqual(['', '\t|A|B']);
  });

  it('is one undo step, which returns the selection too', () => {
    const noteEditor = createEditor('one |two|', 'three');
    noteEditor.execute((state) => moveSelectedText(state, 1, 5));
    noteEditor.undo();

    expect(describeState(noteEditor.state)).toEqual(['one |two|', 'three']);
    expect(noteEditor.canUndo).toBe(false);

    noteEditor.redo();
    expect(describeState(noteEditor.state)).toEqual(['one', 'three|two|']);
  });

  it('does not move whole nodes', () => {
    const noteEditor = createEditor('A|', 'B');
    noteEditor.execute((state) => selectNodes(state, 1));

    expect(run(noteEditor, (state) => moveSelectedText(state, 1, 0))).toEqual(['>A', '>B']);
  });
});

describe('moveSelectedNodes', () => {
  /** Selects from the node with the cursor to the given one, then moves the selection. */
  function moveNodes(
    lines: string[],
    focusNodeIndex: number,
    nodeIndex: number,
    depth: number,
    isFocusModeOn = false,
  ): string[] {
    const noteEditor = createEditor(...lines);
    noteEditor.execute((state) => selectNodes(state, focusNodeIndex));

    return run(noteEditor, (state) =>
      moveSelectedNodes(state, { nodeIndex, depth }, isFocusModeOn),
    );
  }

  it('moves nodes down and up with their subtrees', () => {
    expect(moveNodes(['A|', '\tA1', 'B', 'C'], 0, 3, 0)).toEqual(['B', '>A', '\tA1', 'C']);
    expect(moveNodes(['A', 'B', 'C|', '\tC1', 'D'], 4, 1, 0)).toEqual([
      'A',
      '>C',
      '\t>C1',
      '>D',
      'B',
    ]);
    expect(moveNodes(['A|', 'B'], 0, 2, 0)).toEqual(['B', '>A']);
  });

  it('takes the depth that is possible at the place', () => {
    const lines = ['A', '\tA1', '\tA2', 'B', 'C|'];

    // Between two children: only a child of the same parent, or of the node above.
    expect(moveNodes(lines, 4, 2, 0)).toEqual(['A', '\tA1', '\t>C', '\tA2', 'B']);
    expect(moveNodes(lines, 4, 2, 5)).toEqual(['A', '\tA1', '\t\t>C', '\tA2', 'B']);
    // After the last child: any level.
    expect(moveNodes(lines, 4, 3, 0)).toEqual(['A', '\tA1', '\tA2', '>C', 'B']);
    expect(moveNodes(lines, 4, 3, 1)).toEqual(['A', '\tA1', '\tA2', '\t>C', 'B']);
    // The first node has no parent.
    expect(moveNodes(lines, 4, 0, 3)).toEqual(['>C', 'A', '\tA1', '\tA2', 'B']);
  });

  it('changes only the depth at the place of the selection itself', () => {
    const lines = ['A', 'B|', '\tB1', 'C'];

    for (const nodeIndex of [1, 2, 3]) {
      expect(moveNodes(lines, 1, nodeIndex, 1)).toEqual(['A', '\t>B', '\t\tB1', 'C']);
    }

    expect(moveNodes(['A', '\tB|', 'C'], 1, 2, 0)).toEqual(['A', '>B', 'C']);
  });

  it('never moves nodes into themselves and makes no step when nothing changes', () => {
    const noteEditor = createEditor('A|', '\tA1', '\t\tA2', 'B');
    noteEditor.execute((state) => selectNodes(state, 0));

    for (const nodeIndex of [0, 1, 2, 3]) {
      for (const depth of [0, 1, 2, 3]) {
        noteEditor.execute((state) => moveSelectedNodes(state, { nodeIndex, depth }, false));
      }
    }

    expect(noteEditor.canUndo).toBe(false);
    expect(serializeNote(noteEditor.state.nodes)).toBe('A\n\tA1\n\t\tA2\nB\n');
  });

  it('makes siblings of nodes from different levels', () => {
    expect(moveNodes(['A', '\tA1', '\t\tA2|', '\t\t\tA3', '\tA4', 'B'], 4, 6, 0)).toEqual([
      'A',
      '\tA1',
      'B',
      '>A2',
      '\t>A3',
      '>A4',
    ]);
  });

  it('puts nodes after the hidden children in focus mode', () => {
    const lines = ['A', '\tA1', '\t\tA2', 'B|'];

    // A is the node above for the user, so B can only become its sibling or its child.
    expect(moveNodes([...lines, 'C'], 3, 5, 0, true)).toEqual([...lines.slice(0, 3), 'C', '>B']);
    expect(moveNodes(lines, 3, 3, 4, true)).toEqual(['A', '\tA1', '\t\tA2', '\t>B']);
  });

  it('is one undo step', () => {
    const noteEditor = createEditor('A|', '\tA1', 'B');
    noteEditor.execute((state) => selectNodes(state, 0));
    noteEditor.execute((state) => moveSelectedNodes(state, { nodeIndex: 3, depth: 1 }, false));
    expect(describeState(noteEditor.state)).toEqual(['B', '\t>A', '\t\tA1']);

    noteEditor.undo();
    expect(describeState(noteEditor.state)).toEqual(['>A', '\tA1', 'B']);
    expect(noteEditor.canUndo).toBe(false);
  });

  it('keeps the active node', () => {
    const noteEditor = createEditor('A', 'B|', 'C');
    noteEditor.execute((state) => selectNodes(state, 0));
    noteEditor.execute((state) => moveSelectedNodes(state, { nodeIndex: 3, depth: 0 }, false));

    expect(getActiveNode(noteEditor.state).text).toBe('B');
  });

  it('has no place for text', () => {
    const { state } = createEditor('|A|', 'B');
    expect(findNodePlace(state, { nodeIndex: 2, depth: 0 }, false)).toBeNull();
    expect(findNodePlace(activateNode(state, 1), { nodeIndex: 0, depth: 0 }, false)).toBeNull();
  });
});
