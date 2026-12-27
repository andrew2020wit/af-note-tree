import { computed, effect, inject, Injectable } from '@angular/core';

import type { DeletedNoteNames } from '../../../shared/library';
import { LibraryState } from '../library/library-state';
import { normalizeNoteText, type OpenNote } from '../note-editor/open-note';
import { OpenNotes } from '../note-editor/open-notes';

export type NoteConflictKind =
  /** The file has another text. */
  | 'changed'
  /** The note is in its book, but its file does not exist. */
  | 'missing'
  | 'unreadable'
  /** The note is not in its book any more. */
  | 'deleted';

/** A note with changes in memory whose file was changed outside the application. */
export interface NoteConflict {
  note: OpenNote;
  names: DeletedNoteNames;
  kind: NoteConflictKind;
  /** `null` when there is no readable file. */
  diskText: string | null;
}

/**
 * Finds conflicts by comparing the notes in memory with the files as they were last read. A
 * conflict disappears by itself when its reason does.
 */
@Injectable({ providedIn: 'root' })
export class NoteConflicts {
  private readonly libraryState = inject(LibraryState);
  private readonly openNotes = inject(OpenNotes);
  private resolveCallbacks: (() => void)[] = [];

  readonly conflicts = computed(() =>
    this.openNotes
      .changedNotes()
      .map((note) => this.findConflict(note))
      .filter((conflict) => conflict !== null),
  );

  constructor() {
    effect(() => {
      if (this.conflicts().length === 0) {
        for (const resolve of this.resolveCallbacks.splice(0)) {
          resolve();
        }
      }
    });
  }

  has(note: OpenNote): boolean {
    return this.conflicts().some((conflict) => conflict.note === note);
  }

  /** Resolves when the user has decided about all conflicts. */
  waitUntilResolved(): Promise<void> {
    return this.conflicts().length === 0
      ? Promise.resolve()
      : new Promise((resolve) => this.resolveCallbacks.push(resolve));
  }

  private findConflict(note: OpenNote): NoteConflict | null {
    const { bookId } = note.reference;
    const content = this.libraryState.getNoteContent(note.reference);
    const names = this.libraryState.findNoteNames(note.reference);

    if (!content) {
      const book = this.libraryState.books().find((otherBook) => otherBook.id === bookId);

      // Files of a book with a damaged book.json are not read, but they can still be written.
      return book?.status === 'unreadable'
        ? null
        : { note, names, kind: 'deleted', diskText: null };
    }

    if (content.status !== 'available') {
      return content.status === 'missing' && note.diskText() === null
        ? null
        : { note, names, kind: content.status, diskText: null };
    }

    const isExpectedText =
      content.text === note.diskText() || normalizeNoteText(content.text) === note.text();

    return isExpectedText ? null : { note, names, kind: 'changed', diskText: content.text };
  }
}
