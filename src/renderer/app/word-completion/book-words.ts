import { computed, DestroyRef, effect, inject, Injectable } from '@angular/core';

import { removeMarkup, WordVocabulary } from '../../../core';
import type { NoteContent } from '../../../shared/library';
import { flattenNotes } from '../../../shared/note-tree';
import { LibraryState } from '../library/library-state';
import { CurrentNote } from '../note-editor/current-note';
import type { OpenNote } from '../note-editor/open-note';
import { OpenNotes } from '../note-editor/open-notes';
import { SettingsState } from '../settings/settings-state';

/** Immutable, so an unchanged one is recognized without reading its text. */
interface TextPart {
  readonly text: string;
}

/** Counting goes on in portions of this time, so that it never delays typing. */
const longestPortionMilliseconds = 5;

/** Among the ids of notes, which are never empty. */
const namesKey = '';

/**
 * The words of the current book, for the suggestions while the user types. They are counted in the
 * background after another book is opened. Later only the changed parts of the texts are counted.
 */
@Injectable({ providedIn: 'root' })
export class BookWords {
  private readonly libraryState = inject(LibraryState);
  private readonly openNotes = inject(OpenNotes);
  private readonly currentNote = inject(CurrentNote);
  private readonly settings = inject(SettingsState).settings;

  private wordVocabulary = new WordVocabulary();
  /** Texts whose words are in the vocabulary, by note id. */
  private readonly countedParts = new Map<string, readonly TextPart[]>();
  /** Texts of files without tags. Removing tags again after every change would take time. */
  private readonly fileParts = new WeakMap<NoteContent, readonly TextPart[]>();
  /** Texts that wait for counting, by note id. */
  private readonly waitingParts = new Map<string, readonly TextPart[]>();
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private countedBook: { folderPath: string | null; bookId: string | null } = {
    folderPath: null,
    bookId: null,
  };

  /** `null` when there is nothing to suggest words for. */
  private readonly bookId = computed(() =>
    this.settings().isWordCompletionEnabled
      ? (this.currentNote.note()?.reference.bookId ?? null)
      : null,
  );

  constructor() {
    effect(() => this.followBook());
    inject(DestroyRef).onDestroy(() => this.stopCounting());
  }

  /** What to add to the word that the user has just typed in the note, or `null`. */
  findCompletion(note: OpenNote, typedWord: string): string | null {
    const { bookId, noteId } = note.reference;

    if (bookId !== this.countedBook.bookId) {
      return null;
    }

    // The typed word itself must be counted, see `WordVocabulary`.
    this.countNote(noteId, note.state().nodes);

    return this.wordVocabulary.findCompletion(typedWord);
  }

  /** Finds out which texts have changed. The words are counted later. */
  private followBook(): void {
    const folderPath = this.libraryState.folderPath();
    const bookId = this.bookId();

    // Ids of books may be the same in a copy of a library.
    if (bookId !== this.countedBook.bookId || folderPath !== this.countedBook.folderPath) {
      this.countedBook = { folderPath, bookId };
      this.wordVocabulary = new WordVocabulary();
      this.countedParts.clear();
      this.waitingParts.clear();
    }

    if (bookId === null) {
      this.stopCounting();

      return;
    }

    const notes = flattenNotes(this.libraryState.findAvailableBook(bookId)?.notes ?? []);
    const noteIds = new Set([namesKey, ...notes.map((note) => note.id)]);
    this.waitingParts.set(
      namesKey,
      notes.map((note) => ({ text: note.name })),
    );

    for (const noteId of this.countedParts.keys()) {
      if (!noteIds.has(noteId)) {
        this.waitingParts.set(noteId, []);
      }
    }

    const currentNoteId = this.currentNote.note()?.reference.noteId;

    for (const { id: noteId } of notes) {
      // The current note is counted while the user types in it. Following it here would bring this
      // method back after every letter.
      if (noteId === currentNoteId) {
        this.waitingParts.delete(noteId);
      } else {
        this.waitingParts.set(noteId, this.getParts(bookId, noteId));
      }
    }

    this.timeoutId ??= setTimeout(() => this.countPortion());
  }

  private getParts(bookId: string, noteId: string): readonly TextPart[] {
    const note = this.openNotes.findCurrent({ bookId, noteId });

    if (note) {
      return note.state().nodes;
    }

    const content = this.libraryState.getNoteContent({ bookId, noteId });

    return content ? this.getFileParts(content) : [];
  }

  private getFileParts(content: NoteContent): readonly TextPart[] {
    let parts = this.fileParts.get(content);

    if (!parts) {
      parts = content.status === 'available' ? [{ text: removeMarkup(content.text) }] : [];
      this.fileParts.set(content, parts);
    }

    return parts;
  }

  private countPortion(): void {
    const endTime = performance.now() + longestPortionMilliseconds;
    this.timeoutId = null;

    for (const [noteId, parts] of this.waitingParts) {
      if (performance.now() >= endTime) {
        this.timeoutId = setTimeout(() => this.countPortion());

        return;
      }

      this.countNote(noteId, parts);
    }
  }

  private stopCounting(): void {
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }

    this.waitingParts.clear();
  }

  /** Counts only the parts between the unchanged beginning and the unchanged end. */
  private countNote(noteId: string, parts: readonly TextPart[]): void {
    const previousParts = this.countedParts.get(noteId) ?? [];
    this.waitingParts.delete(noteId);

    if (parts === previousParts) {
      return;
    }

    const shortestLength = Math.min(parts.length, previousParts.length);
    let start = 0;

    while (start < shortestLength && isSamePart(parts[start], previousParts[start])) {
      start++;
    }

    let sameEndLength = 0;

    while (
      sameEndLength < shortestLength - start &&
      isSamePart(parts.at(-1 - sameEndLength), previousParts.at(-1 - sameEndLength))
    ) {
      sameEndLength++;
    }

    for (const part of previousParts.slice(start, previousParts.length - sameEndLength)) {
      this.wordVocabulary.removeText(part.text);
    }

    for (const part of parts.slice(start, parts.length - sameEndLength)) {
      this.wordVocabulary.addText(part.text);
    }

    if (parts.length === 0) {
      this.countedParts.delete(noteId);
    } else {
      this.countedParts.set(noteId, parts);
    }
  }
}

function isSamePart(first: TextPart | undefined, second: TextPart | undefined): boolean {
  return first === second || first?.text === second?.text;
}
