import { createEditorState, selectAllNodes, selectText } from '../../../core';
import { findShortcutCommand } from './editor-shortcuts';

describe('findShortcutCommand', () => {
  const state = selectText(createEditorState('One\nTwo\n'), 0, 0);

  it('leaves keys inside the text to the browser', () => {
    const stateInside = selectText(state, 1, 1);

    for (const shortcut of ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', ' ', 'Ctrl+C']) {
      expect(findShortcutCommand(stateInside, shortcut)).toBeNull();
    }
  });

  it('has commands for the same keys at the edges of the text', () => {
    expect(findShortcutCommand(state, 'Backspace')).not.toBeNull();
    expect(findShortcutCommand(state, 'Delete')).toBeNull();
    expect(findShortcutCommand(selectText(state, 3, 3), 'Delete')).not.toBeNull();
    // With selected text the keys delete it, wherever it ends.
    expect(findShortcutCommand(selectText(state, 3, 0), 'Backspace')).toBeNull();
  });

  it('changes the depth only with the cursor at the start of the text', () => {
    for (const shortcut of ['Tab', 'Shift+Tab']) {
      expect(findShortcutCommand(state, shortcut)).not.toBeNull();
      expect(findShortcutCommand(selectAllNodes(state), shortcut)).not.toBeNull();
      expect(findShortcutCommand(selectText(state, 1, 1), shortcut)).toBeNull();
      expect(findShortcutCommand(selectText(state, 3, 3), shortcut)).toBeNull();
      expect(findShortcutCommand(selectText(state, 3, 0), shortcut)).toBeNull();
    }
  });

  it('does not let the browser scroll while whole nodes are selected', () => {
    const stateWithNodes = selectAllNodes(state);

    for (const shortcut of [' ', 'Shift+ ']) {
      expect(findShortcutCommand(stateWithNodes, shortcut)?.(stateWithNodes, false)).toBe(
        stateWithNodes,
      );
    }
  });

  it('selects the text first and then all nodes', () => {
    const stateWithText = findShortcutCommand(state, 'Ctrl+A')!(state, false);
    expect(stateWithText.selection).toEqual({ kind: 'text', anchorOffset: 0, focusOffset: 3 });

    const stateWithNodes = findShortcutCommand(stateWithText, 'Ctrl+A')!(stateWithText, false);
    expect(stateWithNodes.selection).toEqual({ kind: 'nodes', focusNodeIndex: 1 });
  });
});
