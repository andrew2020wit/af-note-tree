import type { ApplicationBridge } from '../../../shared/application-bridge';
import type { ChoosePictureResult } from '../../../shared/background-picture';
import type {
  AvailableBook,
  Library,
  NoteContent,
  NoteTreeItem,
  SaveLibraryResult,
} from '../../../shared/library';
import { insertNote, moveNote, removeNote, renameNote } from '../../../shared/note-tree';
import {
  defaultLocalState,
  defaultSettings,
  type LocalState,
  type Settings,
} from '../../../shared/settings';

/** Works like the main process, but keeps the library in memory. */
export class FakeApplicationBridge {
  settings: Settings = defaultSettings;
  localState: LocalState = defaultLocalState;
  damagedFilePath: string | null = null;
  chosenFolderPath: string | null = null;
  choosePictureResult: ChoosePictureResult = { status: 'cancelled' };
  library: Library = { folderPath: 'C:\\Library', books: [], noteContents: {} };
  /** Contents of the last commit. Everything in the library is saved until it changes. */
  committedContents: Library['noteContents'] | null = null;
  saveResult: SaveLibraryResult = { status: 'committed' };
  hasUnwrittenText: boolean | null = null;
  isWindowClosed = false;
  keyboardLanguage: string | null = null;
  isKeyboardLanguageWatched = false;
  private closeListener: (() => void) | null = null;
  private keyboardLanguageListener: ((language: string | null) => void) | null = null;
  private createdCount = 0;

  /** Methods can be replaced in a test, for example to fail. */
  readonly bridge: ApplicationBridge = {
    saveLibrary: () => {
      if (this.saveResult.status !== 'failed') {
        this.committedContents = this.library.noteContents;
      }

      return Promise.resolve(this.saveResult);
    },
    findUnsavedChanges: () => {
      const noteIds = this.findUncommittedNotes();
      const hasChanges = Object.values(noteIds).some((ids) => ids.length > 0);

      return Promise.resolve({ status: 'available', hasChanges, noteIds, bookIds: [] });
    },
    writeNote: (bookId, noteId, text, expectedText) => {
      const content = this.library.noteContents[bookId]?.[noteId] ?? { status: 'missing' };
      const currentText = content.status === 'available' ? content.text : null;

      if (content.status === 'unreadable' || currentText !== expectedText) {
        return Promise.resolve({ status: 'conflict', content });
      }

      this.setContent(bookId, noteId, { status: 'available', text });

      return Promise.resolve({ status: 'written' });
    },
    restoreNote: async (bookId, noteId, text, { noteName }) => {
      const note: NoteTreeItem = { id: noteId, name: noteName, children: [] };
      await this.changeNotes(bookId, (notes) => [...notes, note]);
      this.setContent(bookId, noteId, { status: 'available', text });

      return { status: 'written' };
    },
    setHasUnwrittenText: (hasUnwrittenText) => {
      this.hasUnwrittenText = hasUnwrittenText;

      return Promise.resolve();
    },
    acknowledgeCloseRequest: () => Promise.resolve(),
    closeWindow: () => {
      this.isWindowClosed = true;

      return Promise.resolve();
    },
    onCloseRequested: (listener) => {
      this.closeListener = listener;
    },
    watchKeyboardLanguage: () => {
      this.isKeyboardLanguageWatched = true;
      this.switchKeyboard(this.keyboardLanguage);

      return Promise.resolve();
    },
    onKeyboardLanguageChanged: (listener) => {
      this.keyboardLanguageListener = listener;
    },
    getSettings: () =>
      Promise.resolve({ settings: this.settings, damagedFilePath: this.damagedFilePath }),
    changeSettings: (changes) => {
      this.settings = { ...this.settings, ...changes };

      return Promise.resolve(this.settings);
    },
    chooseBackgroundPicture: () => Promise.resolve(this.choosePictureResult),
    getLocalState: () => Promise.resolve(this.localState),
    changeLocalState: (changes) => {
      this.localState = { ...this.localState, ...changes };

      return Promise.resolve();
    },
    chooseLibraryFolder: () => Promise.resolve(this.chosenFolderPath),
    openLibrary: (folderPath) =>
      Promise.resolve({ status: 'opened', library: { ...this.library, folderPath } }),
    readLibrary: () => Promise.resolve(this.library),
    createBook: (name) =>
      this.replaceBook({ status: 'available', id: this.createId('book'), name, notes: [] }),
    renameBook: (bookId, name) => this.replaceBook({ ...this.getBook(bookId), name }),
    deleteBook: (bookId) => {
      const books = this.library.books.filter((book) => book.id !== bookId);
      this.library = { ...this.library, books };

      return Promise.resolve();
    },
    createNote: async (bookId, name, position) => {
      const noteId = this.createId('note');
      const note: NoteTreeItem = { id: noteId, name, children: [] };
      this.setContent(bookId, noteId, { status: 'available', text: '' });

      return {
        noteId,
        book: await this.changeNotes(bookId, (notes) => insertNote(notes, note, position)),
      };
    },
    renameNote: (bookId, noteId, name) =>
      this.changeNotes(bookId, (notes) => renameNote(notes, noteId, name)),
    moveNote: (bookId, noteId, position) =>
      this.changeNotes(bookId, (notes) => moveNote(notes, noteId, position)),
    deleteNote: (bookId, noteId) => this.changeNotes(bookId, (notes) => removeNote(notes, noteId)),
  };

  /** The user presses the close button of the window. */
  requestClose(): void {
    this.closeListener?.();
  }

  switchKeyboard(language: string | null): void {
    this.keyboardLanguage = language;

    if (this.isKeyboardLanguageWatched) {
      this.keyboardLanguageListener?.(language);
    }
  }

  /** Changes a file. A missing content removes the file, but not the note. */
  setContent(bookId: string, noteId: string, content: NoteContent): void {
    this.committedContents ??= this.library.noteContents;
    const { noteContents } = this.library;
    this.library = {
      ...this.library,
      noteContents: { ...noteContents, [bookId]: { ...noteContents[bookId], [noteId]: content } },
    };
  }

  private findUncommittedNotes(): Record<string, string[]> {
    const committedContents = this.committedContents ?? this.library.noteContents;

    return Object.fromEntries(
      Object.entries(this.library.noteContents).map(([bookId, contents]) => [
        bookId,
        Object.keys(contents).filter(
          (noteId) =>
            JSON.stringify(contents[noteId]) !==
            JSON.stringify(committedContents[bookId]?.[noteId]),
        ),
      ]),
    );
  }

  private createId(prefix: string): string {
    this.createdCount++;

    return prefix + String(this.createdCount).padStart(4, '0');
  }

  private getBook(bookId: string): AvailableBook {
    const foundBook = this.library.books.find((book) => book.id === bookId);

    if (foundBook?.status !== 'available') {
      throw new Error(`There is no book "${bookId}"`);
    }

    return foundBook;
  }

  private changeNotes(
    bookId: string,
    change: (notes: NoteTreeItem[]) => NoteTreeItem[],
  ): Promise<AvailableBook> {
    const book = this.getBook(bookId);

    return this.replaceBook({ ...book, notes: change(book.notes) });
  }

  private replaceBook(changedBook: AvailableBook): Promise<AvailableBook> {
    const otherBooks = this.library.books.filter((book) => book.id !== changedBook.id);
    this.library = { ...this.library, books: [...otherBooks, changedBook] };

    return Promise.resolve(changedBook);
  }
}

/** Creates notes from lines like the note file format: a tab for each level. Id equals name. */
export function createNotes(...lines: string[]): NoteTreeItem[] {
  const topLevelNotes: NoteTreeItem[] = [];
  const childrenByLevel: NoteTreeItem[][] = [topLevelNotes];

  for (const line of lines) {
    const name = line.trimStart();
    const level = line.length - name.length;
    const note: NoteTreeItem = { id: name, name, children: [] };
    childrenByLevel[level]?.push(note);
    childrenByLevel[level + 1] = note.children;
  }

  return topLevelNotes;
}
