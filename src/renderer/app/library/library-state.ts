import { computed, inject, Injectable, signal } from '@angular/core';

import { compareBooks } from '../../../shared/book-order';
import type {
  AvailableBook,
  Book,
  DeletedNoteNames,
  Library,
  NoteContent,
  NotePosition,
} from '../../../shared/library';
import { flattenNotes } from '../../../shared/note-tree';
import { getTreeItemKey, type NoteReference } from '../../../shared/settings';
import { APPLICATION_BRIDGE } from '../application-bridge.token';

/**
 * The open library as it is on disk, and changes of its books and notes. Text that is not
 * written yet does not belong here: this state is replaced when the files are read again.
 *
 * Methods reject when the change fails. The state then stays as it was.
 */
@Injectable({ providedIn: 'root' })
export class LibraryState {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly folderPathSignal = signal<string | null>(null);
  private readonly booksSignal = signal<readonly Book[]>([]);
  /** By book id and note id. Kept apart from the tree, which changes without the contents. */
  private readonly noteContentsSignal = signal<Library['noteContents']>({});
  /** By note key. Names stay here when a note disappears from its book. */
  private readonly lastKnownNames = new Map<string, DeletedNoteNames>();

  /** `null` when no library is open. */
  readonly folderPath = this.folderPathSignal.asReadonly();
  /** Sorted by name. */
  readonly books = this.booksSignal.asReadonly();
  readonly noteContents = this.noteContentsSignal.asReadonly();
  readonly availableBooks = computed(() =>
    this.booksSignal().filter((book) => book.status === 'available'),
  );

  setLibrary({ folderPath, books, noteContents }: Library): void {
    if (folderPath !== this.folderPathSignal()) {
      this.lastKnownNames.clear();
    }

    this.folderPathSignal.set(folderPath);
    this.setBooks(books);
    this.noteContentsSignal.set(noteContents);
  }

  /** Reads all files again. */
  async refresh(): Promise<void> {
    const library = await this.applicationBridge.readLibrary();

    // Another library may have been opened in the meantime.
    if (library.folderPath === this.folderPathSignal()) {
      this.setLibrary(library);
    }
  }

  findAvailableBook(bookId: string): AvailableBook | null {
    return this.availableBooks().find((book) => book.id === bookId) ?? null;
  }

  getNoteContent({ bookId, noteId }: NoteReference): NoteContent | null {
    return this.noteContentsSignal()[bookId]?.[noteId] ?? null;
  }

  /** Names of a note, even if it does not exist any more. */
  findNoteNames({ bookId, noteId }: NoteReference): DeletedNoteNames {
    return (
      this.lastKnownNames.get(getTreeItemKey(bookId, noteId)) ?? {
        bookName: bookId,
        noteName: noteId,
      }
    );
  }

  /** The file of the note was read or written apart from the rest of the library. */
  setNoteContent({ bookId, noteId }: NoteReference, content: NoteContent): void {
    this.noteContentsSignal.update((noteContents) => ({
      ...noteContents,
      [bookId]: { ...noteContents[bookId], [noteId]: content },
    }));
  }

  async createBook(name: string): Promise<AvailableBook> {
    const book = await this.applicationBridge.createBook(name);
    await this.applyBook(book);

    return book;
  }

  async renameBook(bookId: string, name: string): Promise<void> {
    await this.applyBook(await this.applicationBridge.renameBook(bookId, name));
  }

  async deleteBook(bookId: string): Promise<void> {
    await this.applicationBridge.deleteBook(bookId);
    this.booksSignal.update((books) => books.filter((book) => book.id !== bookId));

    this.noteContentsSignal.update((noteContents) =>
      Object.fromEntries(Object.entries(noteContents).filter(([id]) => id !== bookId)),
    );
  }

  async createNote(bookId: string, name: string, position: NotePosition): Promise<NoteReference> {
    const { noteId, book } = await this.applicationBridge.createNote(bookId, name, position);
    this.setNoteContent({ bookId, noteId }, { status: 'available', text: '' });
    await this.applyBook(book);

    return { bookId, noteId };
  }

  async renameNote({ bookId, noteId }: NoteReference, name: string): Promise<void> {
    await this.applyBook(await this.applicationBridge.renameNote(bookId, noteId, name));
  }

  async moveNote({ bookId, noteId }: NoteReference, position: NotePosition): Promise<void> {
    await this.applyBook(await this.applicationBridge.moveNote(bookId, noteId, position));
  }

  async deleteNote({ bookId, noteId }: NoteReference): Promise<void> {
    await this.applyBook(await this.applicationBridge.deleteNote(bookId, noteId));
  }

  private setBooks(books: readonly Book[]): void {
    this.booksSignal.set(books.toSorted(compareBooks));

    for (const { id: bookId, name: bookName, notes } of this.availableBooks()) {
      for (const { id: noteId, name: noteName } of flattenNotes(notes)) {
        this.lastKnownNames.set(getTreeItemKey(bookId, noteId), { bookName, noteName });
      }
    }
  }

  /** Replaces the tree of one book and forgets the contents of notes that it lost. */
  private async applyBook(changedBook: AvailableBook): Promise<void> {
    const currentContents = this.noteContentsSignal()[changedBook.id] ?? {};
    const changedContents: Record<string, NoteContent> = {};
    let hasUnknownNote = false;

    for (const { id } of flattenNotes(changedBook.notes)) {
      const content = currentContents[id];

      if (content) {
        changedContents[id] = content;
      } else {
        hasUnknownNote = true;
      }
    }

    this.setBooks([
      ...this.booksSignal().filter((book) => book.id !== changedBook.id),
      changedBook,
    ]);
    this.noteContentsSignal.update((noteContents) => ({
      ...noteContents,
      [changedBook.id]: changedContents,
    }));

    if (hasUnknownNote) {
      // The book was also changed outside the application, for example by a git checkout.
      await this.refresh();
    }
  }
}
