import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { hasNoteLinks, parseNodes, replaceForbiddenCharacters } from '../../core';
import { compareBooks } from '../../shared/book-order';
import type {
  AvailableBook,
  Book,
  BookProblem,
  CreateNoteResult,
  DeletedNoteNames,
  Library,
  NoteContent,
  NotePosition,
  NoteTreeItem,
  WriteNoteResult,
} from '../../shared/library';
import {
  findNote,
  flattenNotes,
  insertNote,
  moveNote,
  removeNote,
  renameNote,
} from '../../shared/note-tree';
import { OperationQueue } from '../../shared/operation-queue';
import {
  type BookContent,
  initialFormatVersion,
  linkFormatVersion,
  type ParsedBook,
  parseBook,
  serializeBook,
} from './book-format';
import {
  isFolder,
  listFolder,
  readFileIfExists,
  removeEmptyFolder,
  removeFile,
  removeTemporaryFiles,
  writeFileAtomically,
} from './file-system';
import { createIdentifier, isIdentifier } from './identifiers';

const bookFileName = 'book.json';
const dataFolderName = 'data';
const noteFileExtension = '.txt';
const recoveredNameLength = 100;

const problemTexts: Record<BookProblem, string> = {
  missingBookFile: 'its book.json file is missing.',
  invalidBookFile: 'its book.json file is damaged.',
  newerFormatVersion: 'it was made by a newer version of the application.',
};

/**
 * Files of one library. Nothing is cached: every operation reads the current files, so
 * changes made outside the application are never overwritten by outdated data.
 */
export class LibraryStore {
  private readonly operationQueue = new OperationQueue();
  private readonly folderPath: string;

  constructor(folderPath: string) {
    this.folderPath = folderPath;
  }

  /** Whether the folder has other files but no books. Hidden files do not count. */
  async isForeignFolder(): Promise<boolean> {
    const names = await fs.readdir(this.folderPath);

    return names.some((name) => !name.startsWith('.')) && (await this.listBookIds()).length === 0;
  }

  async removeTemporaryFiles(): Promise<void> {
    await this.operationQueue.run(async () => {
      for (const bookId of await this.listBookIds()) {
        await removeTemporaryFiles(this.getBookFolderPath(bookId));
        await removeTemporaryFiles(this.getDataFolderPath(bookId));
      }
    });
  }

  /** Resolves when all operations that have already started are finished. */
  async waitForPendingOperations(): Promise<void> {
    await this.operationQueue.run(() => Promise.resolve());
  }

  readLibrary(): Promise<Library> {
    return this.operationQueue.run(async () => {
      await this.assertFolderExists();
      const bookIds = await this.listBookIds();
      const books = await Promise.all(bookIds.map((bookId) => this.readBook(bookId)));
      const noteContents: Library['noteContents'] = {};

      for (const book of books) {
        if (book.status === 'available') {
          noteContents[book.id] = await this.readNoteContents(book);
        }
      }

      return { folderPath: this.folderPath, books: books.sort(compareBooks), noteContents };
    });
  }

  createBook(name: string): Promise<AvailableBook> {
    return this.operationQueue.run(async () => {
      const bookId = createIdentifier(new Set(await fs.readdir(this.folderPath)));
      const content: BookContent = { name: normalizeName(name), notes: [] };
      await fs.mkdir(this.getDataFolderPath(bookId), { recursive: true });

      return this.writeBook(bookId, content);
    });
  }

  renameBook(bookId: string, name: string): Promise<AvailableBook> {
    return this.changeBook(bookId, (book) => ({ ...book, name: normalizeName(name) }));
  }

  /** Deletes the files of the book. Unknown files in its folder are kept. */
  deleteBook(bookId: string): Promise<void> {
    return this.operationQueue.run(async () => {
      const { name } = await this.readAvailableBook(bookId);
      const noteIds = await this.listNoteFileIds(bookId);
      // An interrupted deletion leaves a book without references to missing files. Its remaining
      // notes are found by their files, and the book can be deleted again.
      await this.writeBook(bookId, { name, notes: [] });

      for (const noteId of noteIds) {
        await removeFile(this.getNoteFilePath(bookId, noteId));
      }

      await removeFile(this.getBookFilePath(bookId));
      await removeEmptyFolder(this.getDataFolderPath(bookId));
      await removeEmptyFolder(this.getBookFolderPath(bookId));
    });
  }

  createNote(bookId: string, name: string, position: NotePosition): Promise<CreateNoteResult> {
    return this.operationQueue.run(async () => {
      const book = await this.readAvailableBook(bookId);
      const usedIds = [
        ...flattenNotes(book.notes).map((note) => note.id),
        ...(await this.listNoteFileIds(bookId)),
      ];
      const noteId = createIdentifier(new Set(usedIds));
      const note: NoteTreeItem = { id: noteId, name: normalizeName(name), children: [] };
      const notes = insertNote(book.notes, note, position);

      // The note file goes first: a crash must not leave a reference to a missing file.
      await fs.mkdir(this.getDataFolderPath(bookId), { recursive: true });
      await writeFileAtomically(this.getNoteFilePath(bookId, noteId), '');

      return { noteId, book: await this.writeBook(bookId, { name: book.name, notes }) };
    });
  }

  renameNote(bookId: string, noteId: string, name: string): Promise<AvailableBook> {
    return this.changeBook(bookId, (book) => ({
      ...book,
      notes: renameNote(book.notes, noteId, normalizeName(name)),
    }));
  }

  moveNote(bookId: string, noteId: string, position: NotePosition): Promise<AvailableBook> {
    return this.changeBook(bookId, (book) => ({
      ...book,
      notes: moveNote(book.notes, noteId, position),
    }));
  }

  /** Deletes the note with its nested notes. */
  deleteNote(bookId: string, noteId: string): Promise<AvailableBook> {
    return this.operationQueue.run(async () => {
      const book = await this.readAvailableBook(bookId);
      const deletedNotes = flattenNotes([findNote(book.notes, noteId)]);

      const changedBook = await this.writeBook(bookId, {
        name: book.name,
        notes: removeNote(book.notes, noteId),
      });

      for (const deletedNote of deletedNotes) {
        await removeFile(this.getNoteFilePath(bookId, deletedNote.id));
      }

      return changedBook;
    });
  }

  /**
   * Writes the note only if the file still has the expected text, which is what the caller
   * last read or wrote. `null` means that the file is expected to be missing.
   */
  writeNote(
    bookId: string,
    noteId: string,
    text: string,
    expectedText: string | null,
  ): Promise<WriteNoteResult> {
    return this.operationQueue.run(async () => {
      await this.assertFolderExists();
      await this.assertBookIsWritable(bookId);
      const content = await this.readNoteContent(bookId, noteId);
      const currentText = content.status === 'available' ? content.text : null;

      if (content.status === 'unreadable' || currentText !== expectedText) {
        return { status: 'conflict', content };
      }

      if (currentText !== text) {
        await this.prepareBookForText(bookId, text);
        await fs.mkdir(this.getDataFolderPath(bookId), { recursive: true });
        await writeFileAtomically(this.getNoteFilePath(bookId, noteId), text);
      }

      return { status: 'written' };
    });
  }

  /**
   * Writes a note that was deleted outside the application, and adds it to the end of its book.
   * If the book was deleted too, it is created again. Never overwrites an existing file.
   */
  restoreNote(
    bookId: string,
    noteId: string,
    text: string,
    { bookName, noteName }: DeletedNoteNames,
  ): Promise<WriteNoteResult> {
    return this.operationQueue.run(async () => {
      await this.assertFolderExists();
      await this.assertBookIsWritable(bookId);
      const content = await this.readNoteContent(bookId, noteId);

      if (content.status !== 'missing') {
        return { status: 'conflict', content };
      }

      const isBookDeleted = !(await this.listBookIds()).includes(bookId);
      const book = isBookDeleted
        ? { status: 'available' as const, name: normalizeName(bookName), notes: [] }
        : await this.readBook(bookId);

      await this.prepareBookForText(bookId, text);
      await fs.mkdir(this.getDataFolderPath(bookId), { recursive: true });
      await writeFileAtomically(this.getNoteFilePath(bookId, noteId), text);

      // A damaged book.json is never overwritten.
      if (
        book.status === 'available' &&
        !flattenNotes(book.notes).some((note) => note.id === noteId)
      ) {
        const note: NoteTreeItem = { id: noteId, name: normalizeName(noteName), children: [] };
        await this.writeBook(
          bookId,
          { name: book.name, notes: [...book.notes, note] },
          findFormatVersion(text),
        );
      }

      return { status: 'written' };
    });
  }

  private changeBook(
    bookId: string,
    change: (content: BookContent) => BookContent,
  ): Promise<AvailableBook> {
    return this.operationQueue.run(async () => {
      const { name, notes } = await this.readAvailableBook(bookId);

      return this.writeBook(bookId, change({ name, notes }));
    });
  }

  /**
   * Raises the format version of the book before the first note that needs it is written. If this is
   * interrupted, the book has a newer version than it needs, and nothing is lost. A damaged book.json
   * is never overwritten.
   */
  private async prepareBookForText(bookId: string, text: string): Promise<void> {
    const neededVersion = findFormatVersion(text);

    if (neededVersion === initialFormatVersion) {
      return;
    }

    const parsedBook = await this.readBookFile(bookId);

    if (parsedBook.status === 'available' && parsedBook.formatVersion < neededVersion) {
      await writeFileAtomically(
        this.getBookFilePath(bookId),
        serializeBook(parsedBook.content, neededVersion),
      );
    }
  }

  /** The format version of the book never goes down. */
  private async writeBook(
    bookId: string,
    content: BookContent,
    smallestFormatVersion = initialFormatVersion,
  ): Promise<AvailableBook> {
    const parsedBook = await this.readBookFile(bookId);
    const currentVersion =
      parsedBook.status === 'available' ? parsedBook.formatVersion : initialFormatVersion;
    await writeFileAtomically(
      this.getBookFilePath(bookId),
      serializeBook(content, Math.max(currentVersion, smallestFormatVersion)),
    );

    return { status: 'available', id: bookId, ...content };
  }

  private async readBookFile(bookId: string): Promise<ParsedBook> {
    const buffer = await readFileIfExists(this.getBookFilePath(bookId));

    if (!buffer) {
      return { status: 'unreadable', problem: 'missingBookFile' };
    }

    const text = decodeText(buffer);

    return text === null ? { status: 'unreadable', problem: 'invalidBookFile' } : parseBook(text);
  }

  private async readBook(bookId: string): Promise<Book> {
    const parsedBook = await this.readBookFile(bookId);

    if (parsedBook.status === 'unreadable') {
      return { ...parsedBook, id: bookId };
    }

    const { name, notes } = parsedBook.content;
    const recoveredNotes = await this.recoverUnlistedNotes(bookId, notes);

    return { status: 'available', id: bookId, name, notes: [...notes, ...recoveredNotes] };
  }

  private async readAvailableBook(bookId: string): Promise<AvailableBook> {
    const book = await this.readBook(bookId);

    if (book.status === 'unreadable') {
      throw createBookError(bookId, book.problem);
    }

    return book;
  }

  /** A missing folder, for example on a disconnected drive, is never created again. */
  private async assertFolderExists(): Promise<void> {
    if (!(await isFolder(this.folderPath))) {
      throw new Error(`The library folder ${this.folderPath} does not exist.`);
    }
  }

  /** Notes can be written even when book.json is damaged, but not in a newer format. */
  private async assertBookIsWritable(bookId: string): Promise<void> {
    const book = await this.readBook(bookId);

    if (book.status === 'unreadable' && book.problem === 'newerFormatVersion') {
      throw createBookError(bookId, book.problem);
    }
  }

  /**
   * Note files that book.json does not list. They are written to it with the next change of
   * the book, not on reading, because an external git checkout may still be in progress.
   */
  private async recoverUnlistedNotes(
    bookId: string,
    notes: readonly NoteTreeItem[],
  ): Promise<NoteTreeItem[]> {
    const listedNoteIds = new Set(flattenNotes(notes).map((note) => note.id));
    const recoveredNotes: NoteTreeItem[] = [];

    for (const noteId of await this.listNoteFileIds(bookId)) {
      if (listedNoteIds.has(noteId)) {
        continue;
      }

      const content = await this.readNoteContent(bookId, noteId);

      if (content.status === 'available') {
        const firstText = parseNodes(content.text).find((node) => node.text !== '')?.text;

        // An empty file has no text to lose. It may be left by an interrupted operation.
        if (firstText) {
          // Not `slice`: it could cut an emoji in half.
          const name = Array.from(firstText).slice(0, recoveredNameLength).join('').trim();
          recoveredNotes.push({ id: noteId, name, children: [] });
        }
      } else if (content.status === 'unreadable') {
        recoveredNotes.push({ id: noteId, name: noteId, children: [] });
      }
    }

    return recoveredNotes;
  }

  private async readNoteContents(book: AvailableBook): Promise<Record<string, NoteContent>> {
    const entries = await Promise.all(
      flattenNotes(book.notes).map(
        async (note) => [note.id, await this.readNoteContent(book.id, note.id)] as const,
      ),
    );

    return Object.fromEntries(entries);
  }

  private async readNoteContent(bookId: string, noteId: string): Promise<NoteContent> {
    const buffer = await readFileIfExists(this.getNoteFilePath(bookId, noteId));

    if (!buffer) {
      return { status: 'missing' };
    }

    const text = decodeText(buffer);

    return text === null ? { status: 'unreadable' } : { status: 'available', text };
  }

  private async listBookIds(): Promise<string[]> {
    const names = (await fs.readdir(this.folderPath)).filter(isIdentifier);
    const bookIds: string[] = [];

    for (const name of names) {
      const innerNames = await listFolder(path.join(this.folderPath, name));
      const isBook =
        innerNames.includes(bookFileName) || (await this.listNoteFileIds(name)).length > 0;

      if (isBook) {
        bookIds.push(name);
      }
    }

    return bookIds;
  }

  private async listNoteFileIds(bookId: string): Promise<string[]> {
    const fileNames = await listFolder(this.getDataFolderPath(bookId));

    return fileNames
      .filter((fileName) => fileName.endsWith(noteFileExtension))
      .map((fileName) => fileName.slice(0, -noteFileExtension.length))
      .filter(isIdentifier);
  }

  private getBookFolderPath(bookId: string): string {
    assertIdentifier(bookId);

    return path.join(this.folderPath, bookId);
  }

  private getBookFilePath(bookId: string): string {
    return path.join(this.getBookFolderPath(bookId), bookFileName);
  }

  private getDataFolderPath(bookId: string): string {
    return path.join(this.getBookFolderPath(bookId), dataFolderName);
  }

  private getNoteFilePath(bookId: string, noteId: string): string {
    assertIdentifier(noteId);

    return path.join(this.getDataFolderPath(bookId), noteId + noteFileExtension);
  }
}

function assertIdentifier(value: string): void {
  if (!isIdentifier(value)) {
    throw new Error(`Invalid identifier: ${JSON.stringify(value)}`);
  }
}

function createBookError(bookId: string, problem: BookProblem): Error {
  return new Error(
    `The book in the folder "${bookId}" cannot be changed: ${problemTexts[problem]}`,
  );
}

/** The oldest format that can hold the text of the note. */
function findFormatVersion(noteText: string): number {
  return hasNoteLinks(noteText) ? linkFormatVersion : initialFormatVersion;
}

function normalizeName(name: string): string {
  const normalizedName = replaceForbiddenCharacters(name).trim();

  if (normalizedName === '') {
    throw new Error('A name cannot be empty');
  }

  return normalizedName;
}

/** Returns null for invalid UTF-8: writing such text back would damage the file. */
function decodeText(buffer: Buffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return null;
  }
}
