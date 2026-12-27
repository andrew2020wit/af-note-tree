import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';

import type { WriteNoteResult } from '../../../shared/library';
import { OperationQueue } from '../../../shared/operation-queue';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { LibraryState } from '../library/library-state';
import { normalizeNoteText, type OpenNote } from '../note-editor/open-note';
import { OpenNotes } from '../note-editor/open-notes';
import { describeError, Notices } from '../notices/notices';
import { NoteConflicts } from './note-conflicts';
import { UnsavedChanges } from './unsaved-changes';

const lockErrorPattern = /\b(EACCES|EBUSY|EPERM)\b/;

/**
 * Writes changed notes to disk. Text stays in memory until the main process confirms that it
 * is written. Notes with a conflict wait for the decision of the user.
 */
@Injectable({ providedIn: 'root' })
export class NoteWriter {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly libraryState = inject(LibraryState);
  private readonly openNotes = inject(OpenNotes);
  private readonly noteConflicts = inject(NoteConflicts);
  private readonly unsavedChanges = inject(UnsavedChanges);
  private readonly notices = inject(Notices);
  private readonly operationQueue = new OperationQueue();
  private readonly failures = signal<ReadonlyMap<OpenNote, string>>(new Map());

  /** Notes whose last write has failed. */
  readonly failedNotes = computed(() =>
    this.openNotes.changedNotes().filter((note) => this.failures().has(note)),
  );

  constructor() {
    effect(() => {
      const [failedNote] = this.failedNotes();
      const failedCount = this.failedNotes().length;

      if (!failedNote) {
        untracked(() => this.notices.resolve('writing'));
        return;
      }

      const { noteName } = this.libraryState.findNoteNames(failedNote.reference);
      const subject = failedCount === 1 ? `the note “${noteName}”` : `${failedCount} notes`;
      const details = this.getFailure(failedNote);
      untracked(() =>
        this.notices.report(
          'writing',
          `Could not write ${subject} to disk. The text is kept in memory while the application is open, and writing is tried again. ${details}`,
        ),
      );
    });
  }

  getFailure(note: OpenNote): string {
    return this.failures().get(note) ?? '';
  }

  /** Writes the text that the notes have now. Never rejects, see `failedNotes`. */
  writeAll(): Promise<void> {
    return this.operationQueue.run(async () => {
      this.forgetOldFailures();

      for (const note of this.openNotes.changedNotes()) {
        if (!this.noteConflicts.has(note)) {
          await this.write(note);
        }
      }
    });
  }

  /**
   * Writes all notes and waits until the user has decided about conflicts. Returns whether
   * everything is on disk.
   */
  async writeEverything(): Promise<boolean> {
    await this.writeAll();

    while (this.noteConflicts.conflicts().length > 0) {
      await this.noteConflicts.waitUntilResolved();
      await this.writeAll();
    }

    return this.failedNotes().length === 0;
  }

  /**
   * The same, together with text that is accepted while the writing goes on. To be called only
   * when the user cannot type any more.
   */
  async writeEverythingFinally(): Promise<boolean> {
    let isEverythingWritten = await this.writeEverything();

    while (isEverythingWritten && this.openNotes.changedNotes().length > 0) {
      isEverythingWritten = await this.writeEverything();
    }

    return isEverythingWritten;
  }

  private async write(note: OpenNote): Promise<void> {
    const { bookId, noteId } = note.reference;
    const text = note.text();
    const content = this.libraryState.getNoteContent(note.reference);

    if (content?.status === 'available' && normalizeNoteText(content.text) === text) {
      // Another program has already written the same text.
      note.setDiskText(content.text);
      return;
    }

    let result: WriteNoteResult;

    try {
      result = await this.applicationBridge.writeNote(bookId, noteId, text, note.diskText());
    } catch (error) {
      this.setFailure(note, describeWriteError(error));
      return;
    }

    this.setFailure(note, null);

    // The note may have been deleted in the meantime.
    if (this.openNotes.find(note.reference) !== note) {
      return;
    }

    if (result.status === 'written') {
      // All three belong together: otherwise the note would look changed from outside.
      note.setDiskText(text);
      this.libraryState.setNoteContent(note.reference, { status: 'available', text });
      this.unsavedChanges.addWrittenNote(note);
    } else {
      this.libraryState.setNoteContent(note.reference, result.content);
    }
  }

  /** A change may have been undone after a failure. The next one starts from the beginning. */
  private forgetOldFailures(): void {
    for (const note of this.failures().keys()) {
      if (!note.isChanged()) {
        this.setFailure(note, null);
      }
    }
  }

  private setFailure(note: OpenNote, details: string | null): void {
    if ((this.failures().get(note) ?? null) === details) {
      return;
    }

    const failures = new Map(this.failures());

    if (details === null) {
      failures.delete(note);
    } else {
      failures.set(note, details);
    }

    this.failures.set(failures);
  }
}

/** Messages of the system contain names of temporary files, which are new every time. */
function describeWriteError(error: unknown): string {
  const message = describeError(error);
  const [lockErrorCode] = lockErrorPattern.exec(message) ?? [];

  if (lockErrorCode) {
    return `Another program uses the file, or it is protected from changes (${lockErrorCode}).`;
  }

  return message.includes('ENOSPC') ? 'The disk is full.' : message;
}
