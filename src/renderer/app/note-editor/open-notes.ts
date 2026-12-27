import { computed, inject, Injectable, signal } from '@angular/core';

import { getTreeItemKey, type NoteReference } from '../../../shared/settings';
import { LibraryState } from '../library/library-state';
import { ActiveNodeMemory } from './active-node-memory';
import { OpenNote } from './open-note';

/**
 * Notes that were opened since the start of the application, with their edited text and undo
 * history. They stay here when the user goes to another note, and when `LibraryState` reads
 * the files again.
 */
@Injectable({ providedIn: 'root' })
export class OpenNotes {
  private readonly libraryState = inject(LibraryState);
  private readonly activeNodeMemory = inject(ActiveNodeMemory);
  /** By `OpenNote.key`. */
  private readonly notesSignal = signal<ReadonlyMap<string, OpenNote>>(new Map());

  /** Notes with text that is not on disk yet. */
  readonly changedNotes = computed(() =>
    [...this.notesSignal().values()].filter((note) => note.isChanged()),
  );

  find({ bookId, noteId }: NoteReference): OpenNote | null {
    return this.notesSignal().get(getTreeItemKey(bookId, noteId)) ?? null;
  }

  /**
   * The note in memory if it is still valid. A note without changes becomes outdated when its
   * file gets another text or cannot be read any more.
   */
  findCurrent(reference: NoteReference): OpenNote | null {
    const note = this.find(reference);
    const content = this.libraryState.getNoteContent(reference);
    const isCurrent =
      note?.isChanged() || (content?.status === 'available' && content.text === note?.diskText());

    return isCurrent ? note : null;
  }

  /**
   * Makes the note available through `find`, unless its file cannot be read. If the file has
   * changed, the new text is taken, but never instead of changes that are not on disk.
   */
  open(reference: NoteReference): void {
    const content = this.libraryState.getNoteContent(reference);

    if (content?.status !== 'available' || this.findCurrent(reference)) {
      return;
    }

    const key = getTreeItemKey(reference.bookId, reference.noteId);
    const openNote = new OpenNote(reference, content.text, this.activeNodeMemory.get(key));
    this.notesSignal.update((notes) => new Map(notes).set(key, openNote));
  }

  /** Drops the changes in memory. The file must still be readable to stay open. */
  reopen(reference: NoteReference): void {
    this.forget([reference]);
    this.open(reference);
  }

  /** Another library is being opened. Nothing may have changes at this moment. */
  clear(): void {
    this.notesSignal.set(new Map());
  }

  /** Drops notes that the user has deleted, together with their changes. */
  forget(references: readonly NoteReference[]): void {
    const forgottenKeys = new Set(
      references.map(({ bookId, noteId }) => getTreeItemKey(bookId, noteId)),
    );
    this.notesSignal.update(
      (notes) => new Map([...notes].filter(([key]) => !forgottenKeys.has(key))),
    );
  }
}
