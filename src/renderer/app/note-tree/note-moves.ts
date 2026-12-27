import type { NotePosition, NoteTreeItem } from '../../../shared/library';
import { findNote, flattenNotes, removeNote } from '../../../shared/note-tree';

export type MoveDirection = 'up' | 'down' | 'nest' | 'unnest';
/** `insideStart` is the first child of the target, `inside` is the last one. */
export type DropPlace = 'before' | 'after' | 'insideStart' | 'inside';

export interface NoteLocation {
  parent: NoteTreeItem | null;
  siblings: readonly NoteTreeItem[];
  index: number;
}

export function findNoteLocation(
  notes: readonly NoteTreeItem[],
  noteId: string,
  parent: NoteTreeItem | null = null,
): NoteLocation | null {
  const index = notes.findIndex((note) => note.id === noteId);

  if (index !== -1) {
    return { parent, siblings: notes, index };
  }

  for (const note of notes) {
    const location = findNoteLocation(note.children, noteId, note);

    if (location) {
      return location;
    }
  }

  return null;
}

/** Notes from the top level down to the parent of the note. */
export function findNoteAncestors(notes: readonly NoteTreeItem[], noteId: string): NoteTreeItem[] {
  const parent = findNoteLocation(notes, noteId)?.parent;

  return parent ? [...findNoteAncestors(notes, parent.id), parent] : [];
}

/**
 * New position of a note moved by one step, or null when there is nowhere to move it. As
 * everywhere, the index is counted without the moved note.
 */
export function findMovePosition(
  notes: readonly NoteTreeItem[],
  noteId: string,
  direction: MoveDirection,
): NotePosition | null {
  const location = findNoteLocation(notes, noteId);

  if (!location) {
    return null;
  }

  const { parent, siblings, index } = location;
  const parentId = parent?.id ?? null;
  const previousSibling = siblings[index - 1];

  switch (direction) {
    case 'up':
      return previousSibling ? { parentId, index: index - 1 } : null;
    case 'down':
      return index < siblings.length - 1 ? { parentId, index: index + 1 } : null;
    case 'nest':
      return previousSibling
        ? { parentId: previousSibling.id, index: previousSibling.children.length }
        : null;
    case 'unnest':
      return parent && findPositionAfter(notes, parent.id);
  }
}

/**
 * Position of a note dropped on another one, or null when the note cannot go there or would
 * stay in its place. The target `null` is the book itself: a note can only go inside it.
 */
export function findDropPosition(
  notes: readonly NoteTreeItem[],
  noteId: string,
  targetNoteId: string | null,
  place: DropPlace,
): NotePosition | null {
  const location = findNoteLocation(notes, noteId);

  if (!location) {
    return null;
  }

  const movedNote = findNote(notes, noteId);

  if (flattenNotes([movedNote]).some((note) => note.id === targetNoteId)) {
    return null;
  }

  const position = findPositionNearTarget(removeNote(notes, noteId), targetNoteId, place);
  const isSamePlace =
    position?.parentId === (location.parent?.id ?? null) && position.index === location.index;

  return isSamePlace ? null : position;
}

function findPositionNearTarget(
  notes: readonly NoteTreeItem[],
  targetNoteId: string | null,
  place: DropPlace,
): NotePosition | null {
  if (targetNoteId === null) {
    return place === 'inside' || place === 'insideStart'
      ? { parentId: null, index: place === 'inside' ? notes.length : 0 }
      : null;
  }

  const targetLocation = findNoteLocation(notes, targetNoteId);

  if (!targetLocation) {
    return null;
  }

  const { parent, siblings, index } = targetLocation;

  switch (place) {
    case 'before':
      return { parentId: parent?.id ?? null, index };
    case 'after':
      return { parentId: parent?.id ?? null, index: index + 1 };
    case 'insideStart':
      return { parentId: targetNoteId, index: 0 };
    case 'inside':
      return { parentId: targetNoteId, index: siblings[index]?.children.length ?? 0 };
  }
}

export function findPositionAfter(
  notes: readonly NoteTreeItem[],
  noteId: string,
): NotePosition | null {
  const location = findNoteLocation(notes, noteId);

  return location && { parentId: location.parent?.id ?? null, index: location.index + 1 };
}
