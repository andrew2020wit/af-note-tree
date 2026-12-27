import type { NotePosition, NoteTreeItem } from './library';

/** All notes of the tree, parents before children. */
export function flattenNotes(notes: readonly NoteTreeItem[]): NoteTreeItem[] {
  return notes.flatMap((note) => [note, ...flattenNotes(note.children)]);
}

export function findNote(notes: readonly NoteTreeItem[], noteId: string): NoteTreeItem {
  const foundNote = flattenNotes(notes).find((note) => note.id === noteId);

  if (!foundNote) {
    throw new Error(`There is no note "${noteId}" in the book`);
  }

  return foundNote;
}

export function renameNote(
  notes: readonly NoteTreeItem[],
  noteId: string,
  name: string,
): NoteTreeItem[] {
  findNote(notes, noteId);

  return mapNotes(notes, (note) => (note.id === noteId ? { ...note, name } : note));
}

/** Removes the note together with its nested notes. */
export function removeNote(notes: readonly NoteTreeItem[], noteId: string): NoteTreeItem[] {
  findNote(notes, noteId);

  return withoutNote(notes, noteId);
}

export function insertNote(
  notes: readonly NoteTreeItem[],
  insertedNote: NoteTreeItem,
  { parentId, index }: NotePosition,
): NoteTreeItem[] {
  if (parentId === null) {
    return notes.toSpliced(index, 0, insertedNote);
  }

  findNote(notes, parentId);

  return mapNotes(notes, (note) =>
    note.id === parentId
      ? { ...note, children: note.children.toSpliced(index, 0, insertedNote) }
      : note,
  );
}

/** Moves the note with its nested notes. The index is counted without the moved note. */
export function moveNote(
  notes: readonly NoteTreeItem[],
  noteId: string,
  position: NotePosition,
): NoteTreeItem[] {
  const movedNote = findNote(notes, noteId);

  if (flattenNotes([movedNote]).some((note) => note.id === position.parentId)) {
    throw new Error('A note cannot be moved into itself');
  }

  return insertNote(withoutNote(notes, noteId), movedNote, position);
}

function mapNotes(
  notes: readonly NoteTreeItem[],
  changeNote: (note: NoteTreeItem) => NoteTreeItem,
): NoteTreeItem[] {
  return notes.map((note) =>
    changeNote({ ...note, children: mapNotes(note.children, changeNote) }),
  );
}

function withoutNote(notes: readonly NoteTreeItem[], noteId: string): NoteTreeItem[] {
  return notes
    .filter((note) => note.id !== noteId)
    .map((note) => ({ ...note, children: withoutNote(note.children, noteId) }));
}
