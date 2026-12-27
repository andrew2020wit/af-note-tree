import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import type { NoteContent } from '../../../shared/library';
import type { NoteReference } from '../../../shared/settings';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { LibraryState } from '../library/library-state';
import type { OpenNote } from '../note-editor/open-note';
import { OpenNotes } from '../note-editor/open-notes';
import { createNotes, FakeApplicationBridge } from './fake-application-bridge';

export const bookId = 'work';

/** An open library with the notes `a` and `b` in one book. The text of each is its id. */
export class LibraryFixture {
  readonly fakeBridge = new FakeApplicationBridge();
  readonly libraryState: LibraryState;
  readonly openNotes: OpenNotes;

  constructor() {
    this.fakeBridge.library = {
      folderPath: 'C:\\Library',
      books: [{ status: 'available', id: bookId, name: 'Work', notes: createNotes('a', 'b') }],
      noteContents: { [bookId]: { a: available('a\n'), b: available('b\n') } },
    };
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_BRIDGE, useValue: this.fakeBridge.bridge }],
    });
    this.libraryState = TestBed.inject(LibraryState);
    this.openNotes = TestBed.inject(OpenNotes);
    this.libraryState.setLibrary(this.fakeBridge.library);
  }

  open(noteId: string): OpenNote {
    this.openNotes.open(createReference(noteId));
    const note = this.openNotes.find(createReference(noteId));

    if (!note) {
      throw new Error(`The note "${noteId}" is not open`);
    }

    return note;
  }

  /** Types into the first node and lets the application react. */
  type(note: OpenNote, text: string): void {
    note.typeText(text, text.length, text.length);
    TestBed.tick();
  }

  /** Text of the file, or the reason why there is none. */
  readFile(noteId: string): string {
    const content = this.fakeBridge.library.noteContents[bookId]?.[noteId];

    return content?.status === 'available' ? content.text : `(${content?.status ?? 'deleted'})`;
  }

  changeFile(noteId: string, content: NoteContent | string): void {
    this.fakeBridge.setContent(
      bookId,
      noteId,
      typeof content === 'string' ? available(content) : content,
    );
  }

  /** Another program removes the note with its file. */
  deleteOutside(noteId: string): void {
    const { library } = this.fakeBridge;
    const contents = { ...library.noteContents[bookId] };
    delete contents[noteId];
    this.fakeBridge.library = {
      ...library,
      books: library.books.map((book) =>
        book.status === 'available'
          ? { ...book, notes: book.notes.filter((note) => note.id !== noteId) }
          : book,
      ),
      noteContents: { ...library.noteContents, [bookId]: contents },
    };
  }

  makeWritesFail(message: string): void {
    this.fakeBridge.bridge.writeNote = () => Promise.reject(new Error(message));
  }
}

export function createReference(noteId: string): NoteReference {
  return { bookId, noteId };
}

export function available(text: string): NoteContent {
  return { status: 'available', text };
}

/** Lets promises and effects finish without moving the time. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  }
}
