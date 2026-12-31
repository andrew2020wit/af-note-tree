import { describe, expect, it } from 'vitest';

import { getSelectionMarkup, getSelectionText, pasteMarkup, pasteText } from './clipboard-commands';
import { mergeWithPreviousNode, splitNode, toggleBold } from './editing-commands';
import {
  canLinkSelection,
  findClosestLink,
  findSelectedLinks,
  linkSelection,
  unlinkSelection,
} from './link-commands';
import { moveSelectedText } from './move-commands';
import { selectNodes, selectText } from './navigation-commands';
import type { EditorCommand } from './note-editor';
import { createEditor, describeState } from './testing/editor-notation';

const noteId = 'k3f9x2ab';
const otherNoteId = 'p7m1q8zd';

/** `[text]` is a link to the first note, `{text}` to the other one. */
function toMarkup(line: string): string {
  return line
    .replaceAll('[', `<a href="${noteId}">`)
    .replaceAll('{', `<a href="${otherNoteId}">`)
    .replaceAll(/[\]}]/g, '</a>');
}

function run(line: string, command: EditorCommand): string[] {
  const noteEditor = createEditor(toMarkup(line));
  noteEditor.execute(command);

  return describeState(noteEditor.state);
}

const link: EditorCommand = (state) => linkSelection(state, noteId);

describe('linkSelection', () => {
  it.each([
    ['makes a link from the selected text', 'One |two| three', 'One |[two]| three'],
    ['keeps bold text', 'a|b<b>c</b>|', 'a|[b<b>c</b>]|'],
    ['replaces links in the selection', '{a|b} [c]|d', '{a}|[b c]|d'],
    ['changes the link at the cursor', 'a {b|c} d', 'a [b|c] d'],
    ['changes the link before the cursor', 'a {bc}| d', 'a [bc]| d'],
  ])('%s', (_name, line, result) => {
    expect(run(line, link)).toEqual([toMarkup(result)]);
  });

  it.each(['a| [b]', 'a|  |b', '[a|b|c]', '[a|b]'])('changes nothing in %j', (line) => {
    const { state } = createEditor(toMarkup(line));

    expect(link(state)).toBe(state);
  });

  it('works only with text, not with whole nodes', () => {
    const { state } = createEditor('A|', 'B');
    const stateWithNodes = selectNodes(state, 1);

    expect(canLinkSelection(stateWithNodes)).toBe(false);
    expect(link(stateWithNodes)).toBe(stateWithNodes);
    expect(unlinkSelection(stateWithNodes)).toBe(stateWithNodes);
    expect(findClosestLink(stateWithNodes)).toBeNull();
  });

  it('is one undo step', () => {
    const noteEditor = createEditor('|One| two');
    noteEditor.execute(link);
    noteEditor.undo();
    expect(describeState(noteEditor.state)).toEqual(['|One| two']);

    noteEditor.redo();
    expect(describeState(noteEditor.state)).toEqual([toMarkup('|[One]| two')]);
  });
});

describe('unlinkSelection', () => {
  it.each([
    ['removes the link at the cursor and keeps its text', '[a<b>b|</b>] {c}', 'a<b>b</b>| {c}'],
    ['removes all links that the selection touches', '[ab|c] d {e|f} [g]', 'ab|c d e|f [g]'],
    ['changes nothing without a link', 'a| b [c]', 'a| b [c]'],
  ])('%s', (_name, line, result) => {
    expect(run(line, unlinkSelection)).toEqual([toMarkup(result)]);
  });
});

describe('findClosestLink', () => {
  it.each([
    ['|a [b] c {d}', noteId],
    ['a [b] c c| {d}', otherNoteId],
    ['a [b]| {d}', noteId],
    ['a [b|b]{d}', noteId],
    ['a [b]{d|d}', otherNoteId],
    ['a [b] |c {d}|', otherNoteId],
  ])('finds the one next to the cursor in %j', (line, result) => {
    expect(findClosestLink(createEditor(toMarkup(line)).state)?.noteId).toBe(result);
  });

  it('finds nothing in a node without links', () => {
    const { state } = createEditor('a|', toMarkup('[b]'));

    expect(findClosestLink(state)).toBeNull();
    expect(findSelectedLinks(state)).toEqual([]);
  });
});

describe('links while the text changes', () => {
  it.each([
    ['inside a link', '[a|c]', 'abc', 2, '[ab|c]'],
    ['after a link', '[a]|', 'ab', 2, '[a]b|'],
    ['before a link', '|[b]', 'ab', 1, 'a|[b]'],
    ['between two links', '[a]|{c}', 'abc', 2, '[a]b|{c}'],
    ['instead of a part of a link', '[a|b|c]', 'axc', 2, '[ax|c]'],
    ['instead of a whole link', 'a |[bc]| d', 'a x d', 3, 'a x| d'],
    ['deleting a letter of a link', '[ab|c]', 'ac', 1, '[a|c]'],
    ['deleting a whole link', 'a [b|] c', 'a  c', 2, 'a | c'],
  ])('typing %s', (_name, line, text, offset, result) => {
    const noteEditor = createEditor(toMarkup(line));
    noteEditor.typeText(text, offset);

    expect(describeState(noteEditor.state)).toEqual([toMarkup(result)]);
  });

  it('splits and merges a link together with its node', () => {
    const noteEditor = createEditor(toMarkup('a [b|c] d'));
    noteEditor.execute(splitNode);
    expect(describeState(noteEditor.state)).toEqual([toMarkup('a [b]'), toMarkup('|[c] d')]);

    noteEditor.execute((state) => mergeWithPreviousNode(state, false));
    expect(describeState(noteEditor.state)).toEqual([toMarkup('a [b|c] d')]);
  });

  it('keeps links when text becomes bold', () => {
    expect(run('|a [b]| c', toggleBold)).toEqual([toMarkup('|<b>a </b>[<b>b</b>]| c')]);

    const noteEditor = createEditor(toMarkup('A [b]|'));
    noteEditor.execute((state) => selectNodes(state, 0));
    noteEditor.execute(toggleBold);
    expect(describeState(noteEditor.state)).toEqual([toMarkup('><b>A </b>[<b>b</b>]')]);
  });

  it('moves links with their text', () => {
    expect(run('|[ab]| cd', (state) => moveSelectedText(state, 0, 5))).toEqual([
      toMarkup(' cd|[ab]|'),
    ]);
  });
});

describe('links in the clipboard', () => {
  const isNoteInBook = (id: string): boolean => id === noteId;

  it('are copied for this application, and other programs get only text', () => {
    const { state } = createEditor(toMarkup('|a [b]| c'));

    expect(getSelectionText(state)).toBe('a b');
    expect(getSelectionMarkup(state)).toBe(toMarkup('a [b]'));
    expect(getSelectionMarkup(selectNodes(state, 0))).toBe(toMarkup('a [b] c'));
  });

  it('become text when the book does not have their notes', () => {
    expect(
      run('a|', (state) => pasteMarkup(state, toMarkup('[b] {c <b>d</b>}'), isNoteInBook)),
    ).toEqual([toMarkup('a[b] c <b>d</b>|')]);
    expect(run('a|', (state) => pasteMarkup(state, toMarkup('[b]\n\t{c}'), isNoteInBook))).toEqual([
      'a',
      toMarkup('[b]'),
      '\tc|',
    ]);
  });

  it('are not made from the text of other programs', () => {
    const noteEditor = createEditor('|');
    noteEditor.execute((state) => pasteText(state, toMarkup('[b]')));

    expect(noteEditor.state.nodes[0]).toEqual({ id: 0, depth: 0, text: toMarkup('[b]') });
  });

  it('take text that is pasted inside them', () => {
    expect(run('[a|b]', (state) => pasteText(state, 'x'))).toEqual([toMarkup('[ax|b]')]);
    expect(run('[ab]|', (state) => pasteText(state, 'x'))).toEqual([toMarkup('[ab]x|')]);
    expect(run('[a|b]', (state) => selectText(state, 9, 9))).toEqual([toMarkup('[ab]|')]);
  });
});
