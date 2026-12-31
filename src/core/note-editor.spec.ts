import { describe, expect, it } from 'vitest';

import { getSelectionMarkup, getSelectionText, pasteMarkup, pasteText } from './clipboard-commands';
import {
  deleteSelection,
  indentNodes,
  mergeWithNextNode,
  mergeWithPreviousNode,
  outdentNodes,
  splitNode,
  splitNodeIntoSiblings,
  toggleBold,
} from './editing-commands';
import { createEditorState, type EditorState, getActiveNode } from './editor-state';
import { linkSelection, unlinkSelection } from './link-commands';
import { moveSelectedNodes, moveSelectedText } from './move-commands';
import { activateNode, moveToNextSibling, selectNodes, selectText } from './navigation-commands';
import { NoteEditor } from './note-editor';
import { parseNodes, serializeNote } from './note-format';
import { hasChildren } from './note-node';
import { createEditor, describeState } from './testing/editor-notation';

/** Types characters one by one at the end of the active node. */
function type(noteEditor: NoteEditor, characters: string): void {
  for (const character of characters) {
    const text = getActiveNode(noteEditor.state).text + character;
    noteEditor.typeText(text, text.length);
  }
}

describe('undo', () => {
  it('undoes and redoes typing word by word', () => {
    const noteEditor = createEditor('|');
    type(noteEditor, 'one two');

    noteEditor.undo();
    expect(describeState(noteEditor.state)).toEqual(['one |']);

    noteEditor.undo();
    expect(describeState(noteEditor.state)).toEqual(['|']);
    expect(noteEditor.canUndo).toBe(false);

    noteEditor.redo();
    noteEditor.redo();
    expect(describeState(noteEditor.state)).toEqual(['one two|']);
    expect(noteEditor.canRedo).toBe(false);
  });

  it('separates typing before and after a cursor move', () => {
    const noteEditor = createEditor('|');
    type(noteEditor, 'ab');
    noteEditor.execute((state) => selectText(state, 0, 0));
    noteEditor.typeText('xab', 1);

    noteEditor.undo();
    expect(describeState(noteEditor.state)).toEqual(['|ab']);
  });

  it('separates typing from deleting', () => {
    const noteEditor = createEditor('|');
    type(noteEditor, 'abc');
    noteEditor.typeText('ab', 2);
    noteEditor.typeText('a', 1);

    noteEditor.undo();
    expect(describeState(noteEditor.state)).toEqual(['abc|']);
  });

  it('does not make steps of moving between nodes', () => {
    const noteEditor = createEditor('A|', 'B');
    noteEditor.execute(moveToNextSibling);

    expect(noteEditor.canUndo).toBe(false);
  });

  it('restores a node removed by cleanup', () => {
    const noteEditor = createEditor('|A|', 'B');
    noteEditor.execute(deleteSelection);
    noteEditor.execute(moveToNextSibling);
    expect(describeState(noteEditor.state)).toEqual(['B|']);

    noteEditor.undo();
    expect(describeState(noteEditor.state)).toEqual(['|A|', 'B']);
  });

  it('drops undone steps after a new change', () => {
    const noteEditor = createEditor('A', 'B|');
    noteEditor.execute(indentNodes);
    noteEditor.undo();
    noteEditor.execute(splitNode);

    expect(noteEditor.canRedo).toBe(false);
  });

  it('ignores commands that change nothing', () => {
    const noteEditor = createEditor('A|');
    noteEditor.execute(indentNodes);

    expect(noteEditor.canUndo).toBe(false);
  });
});

/** Repeatable pseudorandom numbers, so a failure can be reproduced by its seed. */
function createRandom(seed: number): (limit: number) => number {
  let value = seed;

  return (limit) => {
    value = (Math.imul(value, 1_664_525) + 1_013_904_223) >>> 0;

    return Math.floor((value / 2 ** 32) * limit);
  };
}

function expectValidState(state: EditorState): void {
  const { nodes, activeNodeIndex, selection } = state;
  const activeNode = getActiveNode(state);

  for (const [i, node] of nodes.entries()) {
    expect(node.depth).toBeGreaterThanOrEqual(0);
    expect(node.depth).toBeLessThanOrEqual((nodes[i - 1]?.depth ?? -1) + 1);
    expect(node.text).not.toMatch(/[\t\r\n]/);

    if (i !== activeNodeIndex) {
      expect(node.text).toBe(node.text.trim());
      expect(node.text !== '' || hasChildren(nodes, i)).toBe(true);
    }
  }

  expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);

  if (selection.kind === 'nodes') {
    expect(nodes[selection.focusNodeIndex]).toBeDefined();
  } else {
    expect(selection.anchorOffset).toBeLessThanOrEqual(activeNode.text.length);
    expect(selection.focusOffset).toBeLessThanOrEqual(activeNode.text.length);
  }

  // Saving and opening the note gives the same content.
  const noteText = serializeNote(nodes);
  expect(serializeNote(parseNodes(noteText))).toBe(noteText);
}

function runRandomAction(noteEditor: NoteEditor, random: (limit: number) => number): void {
  const { nodes } = noteEditor.state;
  const { text } = getActiveNode(noteEditor.state);
  const nodeIndex = random(nodes.length);
  const offset = random(text.length + 1);
  const isFocusModeOn = random(2) === 0;

  const actions: (() => void)[] = [
    () => noteEditor.execute(splitNode),
    () => noteEditor.execute(splitNodeIntoSiblings),
    () => noteEditor.execute((state) => mergeWithPreviousNode(state, isFocusModeOn)),
    () => noteEditor.execute(mergeWithNextNode),
    () => noteEditor.execute(indentNodes),
    () => noteEditor.execute(outdentNodes),
    () => noteEditor.execute(deleteSelection),
    () => noteEditor.execute((state) => activateNode(state, nodeIndex, offset)),
    () => noteEditor.execute((state) => selectNodes(state, nodeIndex)),
    () => noteEditor.execute((state) => selectText(state, offset, random(text.length + 1))),
    () => noteEditor.execute((state) => pasteText(state, getSelectionText(state))),
    () => noteEditor.execute((state) => pasteText(state, 'x\n\t\ty\n\n\tz')),
    () => noteEditor.execute(toggleBold),
    () => noteEditor.execute(unlinkSelection),
    () =>
      noteEditor.execute((state) =>
        linkSelection(state, random(2) === 0 ? 'k3f9x2ab' : 'p7m1q8zd'),
      ),
    () =>
      noteEditor.execute((state) =>
        pasteMarkup(state, getSelectionMarkup(state) ?? '', (noteId) => noteId === 'k3f9x2ab'),
      ),
    () => noteEditor.execute((state) => moveSelectedText(state, nodeIndex, offset)),
    () => {
      const place = { nodeIndex: random(nodes.length + 1), depth: random(5) };
      noteEditor.execute((state) => moveSelectedNodes(state, place, isFocusModeOn));
    },
    () => noteEditor.typeText(`${text.slice(0, offset)}w ${text.slice(offset)}`, offset + 2),
    () => noteEditor.typeText('', 0),
    () => noteEditor.undo(),
    () => noteEditor.redo(),
  ];

  actions[random(actions.length)]?.();
}

describe('random actions', () => {
  it.each(Array.from({ length: 100 }, (_value, i) => i))('keep the note valid, seed %i', (seed) => {
    const random = createRandom(seed);
    const initialState = createEditorState('A\n\tA1\n\t\tA1a\n\tA2\nB\n\tB1\nC');
    const noteEditor = new NoteEditor(initialState);

    for (let i = 0; i < 100; i++) {
      runRandomAction(noteEditor, random);
      expectValidState(noteEditor.state);
    }

    const finalNoteText = serializeNote(noteEditor.state.nodes);

    let undoneStepCount = 0;

    while (noteEditor.canUndo) {
      noteEditor.undo();
      undoneStepCount++;
    }

    expect(serializeNote(noteEditor.state.nodes)).toBe(serializeNote(initialState.nodes));

    for (let i = 0; i < undoneStepCount; i++) {
      noteEditor.redo();
    }

    expect(serializeNote(noteEditor.state.nodes)).toBe(finalNoteText);
  });
});
