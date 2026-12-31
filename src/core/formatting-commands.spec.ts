import { describe, expect, it } from 'vitest';

import { getSelectionMarkup, getSelectionText, pasteMarkup, pasteText } from './clipboard-commands';
import { deleteSelection, mergeWithPreviousNode, splitNode, toggleBold } from './editing-commands';
import { isTypingBold } from './editor-state';
import { moveSelectedText } from './move-commands';
import { selectNodes, selectText } from './navigation-commands';
import { createEditor, describeState } from './testing/editor-notation';

describe('toggleBold', () => {
  it('switches the selected text', () => {
    const noteEditor = createEditor('One |two| three');
    noteEditor.execute(toggleBold);
    expect(describeState(noteEditor.state)).toEqual(['One |<b>two</b>| three']);

    noteEditor.execute(toggleBold);
    expect(describeState(noteEditor.state)).toEqual(['One |two| three']);
  });

  it('makes everything bold when only a part of the selection is', () => {
    const noteEditor = createEditor('|One <b>two</b>| three');
    noteEditor.execute(toggleBold);

    expect(describeState(noteEditor.state)).toEqual(['|<b>One two</b>| three']);
  });

  it('switches a part of bold text', () => {
    const noteEditor = createEditor('<b>One |two| three</b>');
    noteEditor.execute(toggleBold);

    expect(describeState(noteEditor.state)).toEqual(['<b>One </b>|two|<b> three</b>']);
  });

  it('switches selected nodes with everything nested in them', () => {
    const noteEditor = createEditor('A|', '\t<b>B</b>', 'C', 'D');
    noteEditor.execute((state) => selectNodes(state, 2));
    noteEditor.execute(toggleBold);
    expect(describeState(noteEditor.state)).toEqual(['><b>A</b>', '\t><b>B</b>', '><b>C</b>', 'D']);

    noteEditor.execute(toggleBold);
    expect(describeState(noteEditor.state)).toEqual(['>A', '\t>B', '>C', 'D']);
  });

  it('is one undo step', () => {
    const noteEditor = createEditor('|One| two');
    noteEditor.execute(toggleBold);
    noteEditor.undo();
    expect(describeState(noteEditor.state)).toEqual(['|One| two']);

    noteEditor.redo();
    expect(describeState(noteEditor.state)).toEqual(['|<b>One</b>| two']);
  });

  it('chooses the format of the next letters when nothing is selected', () => {
    const noteEditor = createEditor('a|');
    noteEditor.execute(toggleBold);
    expect(noteEditor.canUndo).toBe(false);
    expect(isTypingBold(noteEditor.state)).toBe(true);

    noteEditor.typeText('ab', 2);
    noteEditor.typeText('abc', 3);
    expect(describeState(noteEditor.state)).toEqual(['a<b>bc</b>|']);

    noteEditor.execute(toggleBold);
    noteEditor.typeText('abcd', 4);
    noteEditor.typeText('abcde', 5);
    expect(describeState(noteEditor.state)).toEqual(['a<b>bc</b>de|']);
  });

  it('forgets the chosen format when the cursor moves', () => {
    const noteEditor = createEditor('ab|');
    noteEditor.execute(toggleBold);
    noteEditor.execute((state) => selectText(state, 2, 2));
    expect(isTypingBold(noteEditor.state)).toBe(true);

    noteEditor.execute((state) => selectText(state, 1, 1));
    expect(isTypingBold(noteEditor.state)).toBe(false);
  });
});

describe('typing', () => {
  it.each([
    ['inside bold text', '<b>a|c</b>', 'abc', 2, '<b>ab|c</b>'],
    ['after bold text', '<b>a</b>|c', 'abc', 2, '<b>ab</b>|c'],
    ['before bold text', 'a|<b>c</b>', 'abc', 2, 'ab|<b>c</b>'],
    ['at the start of the node', '|<b>c</b>', 'bc', 1, '<b>b|c</b>'],
    ['the same letter before bold text', 'a|<b>a</b>', 'aaa', 2, 'aa|<b>a</b>'],
    ['the same letter in bold text', 'a<b>a|</b>', 'aaa', 3, 'a<b>aa</b>|'],
    ['instead of a selection', 'a |<b>bc</b>| d', 'a x d', 3, 'a <b>x</b>| d'],
  ])('%s', (_name, line, text, offset, result) => {
    const noteEditor = createEditor(line);
    noteEditor.typeText(text, offset);

    expect(describeState(noteEditor.state)).toEqual([result]);
  });

  it('keeps the format around deleted letters', () => {
    const noteEditor = createEditor('a<b>a|a</b>a');
    noteEditor.typeText('aaa', 1);
    expect(describeState(noteEditor.state)).toEqual(['a|<b>a</b>a']);

    noteEditor.typeText('aa', 1);
    expect(describeState(noteEditor.state)).toEqual(['a|a']);
  });

  it('keeps typed tags as text', () => {
    const noteEditor = createEditor('|');
    noteEditor.typeText('<b>', 3);

    expect(describeState(noteEditor.state)).toEqual(['&lt;b>|']);
  });
});

describe('commands keep bold text', () => {
  it('when a node is split and merged', () => {
    const noteEditor = createEditor('a<b>b|c</b>d');
    noteEditor.execute(splitNode);
    expect(describeState(noteEditor.state)).toEqual(['a<b>b</b>', '|<b>c</b>d']);

    noteEditor.execute((state) => mergeWithPreviousNode(state, false));
    expect(describeState(noteEditor.state)).toEqual(['a<b>b|c</b>d']);
  });

  it('when a part of a node becomes its first child', () => {
    const noteEditor = createEditor('a<b>b|c</b>d', '\tA');
    noteEditor.execute(splitNode);
    expect(describeState(noteEditor.state)).toEqual(['a<b>b</b>', '\t|<b>c</b>d', '\tA']);
  });

  it('when text is deleted', () => {
    const noteEditor = createEditor('<b>a|b</b>c|d<b>e</b>');
    noteEditor.execute(deleteSelection);

    expect(describeState(noteEditor.state)).toEqual(['<b>a</b>|d<b>e</b>']);
  });

  it('when text is moved', () => {
    const noteEditor = createEditor('a|<b>b</b>c|', 'xy');
    noteEditor.execute((state) => moveSelectedText(state, 1, 1));

    expect(describeState(noteEditor.state)).toEqual(['a', 'x|<b>b</b>c|y']);
  });

  it('when a node is left', () => {
    const noteEditor = createEditor('<b>a|</b>', 'b');
    noteEditor.typeText('  a  ', 5);
    noteEditor.execute((state) => ({ ...state, activeNodeIndex: 1 }));

    expect(noteEditor.state.nodes[0]).toEqual({
      id: 0,
      depth: 0,
      text: 'a',
      boldRanges: [{ start: 0, end: 1 }],
    });
  });
});

describe('clipboard', () => {
  it('has text without tags for other programs, and the format for this one', () => {
    const { state } = createEditor('|a <b>b</b>| c');

    expect(getSelectionText(state)).toBe('a b');
    expect(getSelectionMarkup(state)).toBe('a <b>b</b>');
  });

  it('has only text when nothing is bold', () => {
    const { state } = createEditor('|a <div>&lt;div> b| <b>c</b>');

    expect(getSelectionText(state)).toBe('a <div> b');
    expect(getSelectionMarkup(state)).toBeNull();
  });

  it('copies whole nodes', () => {
    const { state } = createEditor('A', '\tB|', '\t\t<b>C</b> &lt;b>');
    const selectedState = selectNodes(state, 2);

    expect(getSelectionText(selectedState)).toBe('B\n\tC <b>');
    expect(getSelectionMarkup(selectedState)).toBe('B\n\t<b>C</b> &lt;b>');
  });

  it('pastes the format', () => {
    const noteEditor = createEditor('a|b');
    noteEditor.execute((state) => pasteMarkup(state, ' <b>x</b> <i>y</i>', () => false));
    expect(describeState(noteEditor.state)).toEqual(['a <b>x</b> y|b']);

    noteEditor.execute((state) => pasteMarkup(state, 'C\n\t<b>D</b>', () => false));
    expect(describeState(noteEditor.state)).toEqual(['a <b>x</b> yb', 'C', '\t<b>D</b>|']);
  });

  it('pastes tags of other programs as text', () => {
    const noteEditor = createEditor('a|');
    noteEditor.execute((state) => pasteText(state, '<b>x</b>'));
    expect(noteEditor.state.nodes[0]?.text).toBe('a<b>x</b>');

    noteEditor.execute((state) => pasteText(state, '<p>\n\t<i>y</i>'));
    expect(noteEditor.state.nodes.map((node) => node.text)).toEqual([
      'a<b>x</b>',
      '<p>',
      '<i>y</i>',
    ]);
  });

  it('gives text of other programs the format at the cursor', () => {
    const noteEditor = createEditor('<b>a|b</b>');
    noteEditor.execute((state) => pasteText(state, 'x'));

    expect(describeState(noteEditor.state)).toEqual(['<b>ax|b</b>']);
  });
});
