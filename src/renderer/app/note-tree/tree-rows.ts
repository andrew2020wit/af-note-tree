import { getBookLabel } from '../../../shared/book-order';
import type { Book, BookProblem, Library, NoteTreeItem } from '../../../shared/library';
import { flattenNotes } from '../../../shared/note-tree';
import { getTreeItemKey } from '../../../shared/settings';

export type TreeRowProblem = BookProblem | 'missingNote' | 'unreadableNote';

/** `inside` marks a collapsed row that hides unsaved notes. */
export type UnsavedMark = 'own' | 'inside';

/** A visible line of the left panel: a book or a note. */
export interface TreeRow {
  /** Unique in the whole tree. */
  key: string;
  bookId: string;
  /** `null` for a book. */
  noteId: string | null;
  parentKey: string | null;
  name: string;
  /** Books have level 1. */
  level: number;
  /** Position among its siblings, starting with 1. */
  position: number;
  siblingCount: number;
  childCount: number;
  isExpanded: boolean;
  problem: TreeRowProblem | null;
  unsavedMark: UnsavedMark | null;
}

/** Rows of all items whose ancestors are expanded, in display order. */
export function createTreeRows(
  books: readonly Book[],
  noteContents: Library['noteContents'],
  expandedKeys: ReadonlySet<string>,
  unsavedKeys: ReadonlySet<string>,
): TreeRow[] {
  const rows: TreeRow[] = [];

  function findUnsavedMark(
    key: string,
    bookId: string,
    childNotes: readonly NoteTreeItem[],
  ): UnsavedMark | null {
    if (unsavedKeys.has(key)) {
      return 'own';
    }

    const hasUnsavedInside =
      unsavedKeys.size > 0 &&
      !expandedKeys.has(key) &&
      flattenNotes(childNotes).some((note) => unsavedKeys.has(getTreeItemKey(bookId, note.id)));

    return hasUnsavedInside ? 'inside' : null;
  }

  function addNoteRows(bookId: string, notes: readonly NoteTreeItem[], parentRow: TreeRow): void {
    for (const [i, note] of notes.entries()) {
      const key = getTreeItemKey(bookId, note.id);
      const row: TreeRow = {
        key,
        bookId,
        noteId: note.id,
        parentKey: parentRow.key,
        name: note.name,
        level: parentRow.level + 1,
        position: i + 1,
        siblingCount: notes.length,
        childCount: note.children.length,
        isExpanded: note.children.length > 0 && expandedKeys.has(key),
        problem: findNoteProblem(noteContents, bookId, note.id),
        unsavedMark: findUnsavedMark(key, bookId, note.children),
      };
      rows.push(row);

      if (row.isExpanded) {
        addNoteRows(bookId, note.children, row);
      }
    }
  }

  for (const [i, book] of books.entries()) {
    const key = getTreeItemKey(book.id, null);
    const notes = book.status === 'available' ? book.notes : [];
    const row: TreeRow = {
      key,
      bookId: book.id,
      noteId: null,
      parentKey: null,
      name: getBookLabel(book),
      level: 1,
      position: i + 1,
      siblingCount: books.length,
      childCount: notes.length,
      isExpanded: notes.length > 0 && expandedKeys.has(key),
      problem: book.status === 'unreadable' ? book.problem : null,
      unsavedMark: findUnsavedMark(key, book.id, notes),
    };
    rows.push(row);

    if (row.isExpanded) {
      addNoteRows(book.id, notes, row);
    }
  }

  return rows;
}

function findNoteProblem(
  noteContents: Library['noteContents'],
  bookId: string,
  noteId: string,
): TreeRowProblem | null {
  switch (noteContents[bookId]?.[noteId]?.status) {
    case 'missing':
      return 'missingNote';
    case 'unreadable':
      return 'unreadableNote';
    default:
      return null;
  }
}
