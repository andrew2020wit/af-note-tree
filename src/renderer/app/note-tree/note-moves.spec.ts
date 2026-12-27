import type { NotePosition, NoteTreeItem } from '../../../shared/library';
import { moveNote } from '../../../shared/note-tree';
import { createNotes } from '../testing/fake-application-bridge';
import {
  type DropPlace,
  findDropPosition,
  findMovePosition,
  findNoteAncestors,
  type MoveDirection,
} from './note-moves';

function describeNotes(notes: readonly NoteTreeItem[], indentation = ''): string[] {
  return notes.flatMap((note) => [
    indentation + note.name,
    ...describeNotes(note.children, `${indentation}\t`),
  ]);
}

const notes = createNotes('a', '\tb', '\t\tc', '\td', 'e', 'f');

/** Lines of the tree after the move, or null when there is no move. */
function applyMove(noteId: string, position: NotePosition | null): string[] | null {
  return position && describeNotes(moveNote(notes, noteId, position));
}

describe('findMovePosition', () => {
  it.each<[string, MoveDirection, string[] | null]>([
    ['e', 'up', ['e', 'a', '\tb', '\t\tc', '\td', 'f']],
    ['a', 'up', null],
    ['b', 'down', ['a', '\td', '\tb', '\t\tc', 'e', 'f']],
    ['d', 'down', null],
    ['f', 'nest', ['a', '\tb', '\t\tc', '\td', 'e', '\tf']],
    ['e', 'nest', ['a', '\tb', '\t\tc', '\td', '\te', 'f']],
    ['b', 'nest', null],
    ['b', 'unnest', ['a', '\td', 'b', '\tc', 'e', 'f']],
    ['c', 'unnest', ['a', '\tb', '\tc', '\td', 'e', 'f']],
    ['a', 'unnest', null],
    ['unknown', 'up', null],
  ])('%s: %s', (noteId, direction, expectedLines) => {
    expect(applyMove(noteId, findMovePosition(notes, noteId, direction))).toEqual(expectedLines);
  });
});

describe('findDropPosition', () => {
  it.each<[string, string | null, DropPlace, string[] | null]>([
    ['f', 'a', 'before', ['f', 'a', '\tb', '\t\tc', '\td', 'e']],
    ['a', 'e', 'after', ['e', 'a', '\tb', '\t\tc', '\td', 'f']],
    ['a', 'f', 'inside', ['e', 'f', '\ta', '\t\tb', '\t\t\tc', '\t\td']],
    ['e', 'a', 'insideStart', ['a', '\te', '\tb', '\t\tc', '\td', 'f']],
    ['b', 'a', 'inside', ['a', '\td', '\tb', '\t\tc', 'e', 'f']],
    ['c', null, 'inside', ['a', '\tb', '\td', 'e', 'f', 'c']],
    ['c', null, 'insideStart', ['c', 'a', '\tb', '\td', 'e', 'f']],
    // Nothing changes.
    ['a', 'e', 'before', null],
    ['f', 'e', 'after', null],
    ['d', 'a', 'inside', null],
    ['b', 'a', 'insideStart', null],
    ['f', null, 'inside', null],
    // Not possible.
    ['a', 'a', 'inside', null],
    ['a', 'c', 'after', null],
    ['a', null, 'before', null],
    ['a', 'unknown', 'after', null],
    ['unknown', 'a', 'after', null],
  ])('%s to %s, %s', (noteId, targetNoteId, place, expectedLines) => {
    const position = findDropPosition(notes, noteId, targetNoteId, place);

    expect(applyMove(noteId, position)).toEqual(expectedLines);
  });
});

describe('findNoteAncestors', () => {
  it('lists parents from the top level down', () => {
    expect(findNoteAncestors(notes, 'c').map((note) => note.id)).toEqual(['a', 'b']);
    expect(findNoteAncestors(notes, 'a')).toEqual([]);
  });
});
