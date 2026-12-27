import { inject, Injectable, signal } from '@angular/core';

import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { LibraryState } from '../library/library-state';
import { OpenNotes } from '../note-editor/open-notes';
import { findPositionAfter } from '../note-tree/note-moves';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { Notices } from '../notices/notices';
import { LibraryRefresher } from './library-refresher';
import type { NoteConflict } from './note-conflicts';
import { NoteWriter } from './note-writer';

/** Carries out the decision of the user about a conflict. After a failure it stays open. */
@Injectable({ providedIn: 'root' })
export class ConflictResolver {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly libraryState = inject(LibraryState);
  private readonly openNotes = inject(OpenNotes);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly noteWriter = inject(NoteWriter);
  private readonly libraryRefresher = inject(LibraryRefresher);
  private readonly notices = inject(Notices);
  private readonly isBusySignal = signal(false);

  readonly isBusy = this.isBusySignal.asReadonly();

  /** The changes in memory are lost. */
  keepDiskVersion({ note }: NoteConflict): void {
    if (!this.isBusy()) {
      this.openNotes.reopen(note.reference);
      this.noteTreeState.followLibrary();
    }
  }

  /** The version on disk is lost, unless its file is not readable. */
  async keepMemoryVersion(conflict: NoteConflict): Promise<void> {
    if (this.isBusy()) {
      return;
    }

    this.isBusySignal.set(true);
    this.notices.resolve('conflict');

    try {
      await this.writeMemoryVersion(conflict);
    } catch (error) {
      this.notices.report('conflict', 'Could not write your version of the note.', error);
    } finally {
      this.isBusySignal.set(false);
    }
  }

  private async writeMemoryVersion(conflict: NoteConflict): Promise<void> {
    const { note, kind, diskText } = conflict;

    switch (kind) {
      case 'changed':
      case 'missing':
        // From now on this is the expected text, so the next write replaces it. If the file
        // changes once more before that, the user is asked again.
        note.setDiskText(diskText);
        await this.noteWriter.writeAll();
        break;
      case 'deleted':
        await this.restoreNote(conflict);
        break;
      case 'unreadable':
        await this.copyToNewNote(conflict);
        break;
    }
  }

  private async restoreNote({ note, names }: NoteConflict): Promise<void> {
    const { bookId, noteId } = note.reference;
    await this.applicationBridge.restoreNote(bookId, noteId, note.text(), names);
    // Then the note is in the tree again and has the same text as its file, which ends the
    // conflict. If another program has created the file first, the user is asked again.
    await this.libraryRefresher.refresh();
  }

  /** An unreadable file is never overwritten, so the text goes to another one. */
  private async copyToNewNote({ note, names }: NoteConflict): Promise<void> {
    const { bookId, noteId } = note.reference;
    const notes = this.libraryState.findAvailableBook(bookId)?.notes ?? [];
    const newReference = await this.libraryState.createNote(
      bookId,
      `${names.noteName} (my version)`,
      findPositionAfter(notes, noteId) ?? { parentId: null, index: notes.length },
    );
    const text = note.text();
    const result = await this.applicationBridge.writeNote(bookId, newReference.noteId, text, '');

    if (result.status === 'conflict') {
      throw new Error('The new note was changed by another program.');
    }

    this.libraryState.setNoteContent(newReference, { status: 'available', text });
    this.openNotes.forget([note.reference]);
    this.noteTreeState.selectNote(newReference);
  }
}
