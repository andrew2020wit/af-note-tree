import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

import type { AvailableBook, NoteTreeItem } from '../../shared/library';
import { LibraryStore } from './library-store';
import { createTemporaryFolder, writeFiles } from './testing/temporary-folder';

const bookId = 'h4w8c2nt';
const topLevelEnd = { parentId: null, index: 100 };

const bookText = JSON.stringify({
  formatVersion: 1,
  name: 'Work',
  notes: [
    { id: 'aaaaaaaa', name: 'A', children: [{ id: 'bbbbbbbb', name: 'B' }] },
    { id: 'cccccccc', name: 'C' },
  ],
});

const bookFiles = {
  [`${bookId}/book.json`]: bookText,
  [`${bookId}/data/aaaaaaaa.txt`]: 'Text A\n',
  [`${bookId}/data/bbbbbbbb.txt`]: 'Text B\n',
  [`${bookId}/data/cccccccc.txt`]: 'Text C\n',
};

async function createStore(files: Record<string, string | Buffer> = bookFiles) {
  const folderPath = await createTemporaryFolder();
  await writeFiles(folderPath, files);

  return { folderPath, libraryStore: new LibraryStore(folderPath) };
}

/** Describes a tree as `A(B) C`. */
function describeNotes(notes: readonly NoteTreeItem[]): string {
  return notes
    .map(({ name, children }) =>
      children.length === 0 ? name : `${name}(${describeNotes(children)})`,
    )
    .join(' ');
}

async function readOnlyBook(libraryStore: LibraryStore): Promise<AvailableBook> {
  const { books } = await libraryStore.readLibrary();
  const [book] = books;

  if (books.length !== 1 || book?.status !== 'available') {
    throw new Error('Expected one available book');
  }

  return book;
}

describe('reading a library', () => {
  it('reads books and notes', async () => {
    const { folderPath, libraryStore } = await createStore();
    const library = await libraryStore.readLibrary();

    expect(library.folderPath).toBe(folderPath);
    expect(describeNotes(await readOnlyBook(libraryStore).then((book) => book.notes))).toBe(
      'A(B) C',
    );
    expect(library.noteContents[bookId]).toEqual({
      aaaaaaaa: { status: 'available', text: 'Text A\n' },
      bbbbbbbb: { status: 'available', text: 'Text B\n' },
      cccccccc: { status: 'available', text: 'Text C\n' },
    });
  });

  it('sorts books by name and ignores other folders and files', async () => {
    const createBookText = (name: string) => JSON.stringify({ formatVersion: 1, name, notes: [] });
    const { libraryStore } = await createStore({
      'aaaaaaaa/book.json': createBookText('Book 10'),
      'bbbbbbbb/book.json': createBookText('Book 2'),
      'cccccccc/other.txt': '',
      dddddddd: 'a file, not a folder',
      'Other folder/book.json': createBookText('Other'),
    });
    const { books } = await libraryStore.readLibrary();

    expect(books.map((book) => book.id)).toEqual(['bbbbbbbb', 'aaaaaaaa']);
  });

  it('marks missing and unreadable notes and does not create files', async () => {
    const { folderPath, libraryStore } = await createStore({
      [`${bookId}/book.json`]: bookText,
      [`${bookId}/data/aaaaaaaa.txt`]: Buffer.from([0xff, 0xfe, 0x41]),
      [`${bookId}/data/cccccccc.txt`]: 'Text C\n',
    });
    const { noteContents } = await libraryStore.readLibrary();

    expect(noteContents[bookId]).toEqual({
      aaaaaaaa: { status: 'unreadable' },
      bbbbbbbb: { status: 'missing' },
      cccccccc: { status: 'available', text: 'Text C\n' },
    });
    expect(await fs.readdir(path.join(folderPath, bookId, 'data'))).toHaveLength(2);
  });

  it('reports damaged books and leaves their files alone', async () => {
    const { folderPath, libraryStore } = await createStore({
      'aaaaaaaa/book.json': '{ damaged',
      'aaaaaaaa/data/k3f9x2ab.txt': 'Text\n',
      'bbbbbbbb/data/k3f9x2ab.txt': 'Text\n',
      'cccccccc/book.json': '{ "formatVersion": 3 }',
    });
    const { books } = await libraryStore.readLibrary();

    expect(books).toEqual([
      { status: 'unreadable', id: 'aaaaaaaa', problem: 'invalidBookFile' },
      { status: 'unreadable', id: 'bbbbbbbb', problem: 'missingBookFile' },
      { status: 'unreadable', id: 'cccccccc', problem: 'newerFormatVersion' },
    ]);
    await expect(libraryStore.renameBook('aaaaaaaa', 'New')).rejects.toThrow(
      'book.json file is damaged',
    );
    await expect(libraryStore.createNote('aaaaaaaa', 'New', topLevelEnd)).rejects.toThrow();
    expect(await fs.readFile(path.join(folderPath, 'aaaaaaaa/book.json'), 'utf8')).toBe(
      '{ damaged',
    );
  });

  it('adds unlisted notes to the end and saves them with the next change', async () => {
    const { folderPath, libraryStore } = await createStore({
      ...bookFiles,
      [`${bookId}/data/dddddddd.txt`]: 'Lost note\n\tText\n',
      [`${bookId}/data/eeeeeeee.txt`]: '\n',
      [`${bookId}/data/readme.txt`]: 'Not a note\n',
    });
    const bookFilePath = path.join(folderPath, bookId, 'book.json');

    expect(describeNotes((await readOnlyBook(libraryStore)).notes)).toBe('A(B) C Lost note');
    expect(await fs.readFile(bookFilePath, 'utf8')).toBe(bookText);

    await libraryStore.renameBook(bookId, 'Renamed');
    expect(await fs.readFile(bookFilePath, 'utf8')).toContain('Lost note');
  });

  it('removes temporary files left by a crash', async () => {
    const { folderPath, libraryStore } = await createStore({
      ...bookFiles,
      [`${bookId}/.book.json.a1b2c3d4.tmp`]: '{',
      [`${bookId}/data/.aaaaaaaa.txt.a1b2c3d4.tmp`]: 'Te',
    });

    await libraryStore.removeTemporaryFiles();

    expect((await fs.readdir(path.join(folderPath, bookId))).sort()).toEqual(['book.json', 'data']);
    expect(await fs.readdir(path.join(folderPath, bookId, 'data'))).toHaveLength(3);
  });

  it('recognizes a folder that is not a library', async () => {
    const isForeignFolder = async (files: Record<string, string>) =>
      (await createStore(files)).libraryStore.isForeignFolder();

    expect(await isForeignFolder({ 'photo.txt': '' })).toBe(true);
    expect(await isForeignFolder({})).toBe(false);
    expect(await isForeignFolder({ '.git/HEAD': '' })).toBe(false);
    expect(await isForeignFolder({ ...bookFiles, 'photo.txt': '' })).toBe(false);
  });
});

describe('changing books', () => {
  it('creates, renames and deletes a book', async () => {
    const { folderPath, libraryStore } = await createStore({});
    const book = await libraryStore.createBook(' My\nbook ');

    expect(await readOnlyBook(libraryStore)).toEqual({ ...book, name: 'My book', notes: [] });
    expect((await libraryStore.renameBook(book.id, 'Other')).name).toBe('Other');
    await expect(libraryStore.renameBook(book.id, ' ')).rejects.toThrow('empty');

    await libraryStore.createNote(book.id, 'Note', topLevelEnd);
    await libraryStore.deleteBook(book.id);
    expect(await fs.readdir(folderPath)).toEqual([]);
  });

  it('keeps unknown files when deleting a book', async () => {
    const { folderPath, libraryStore } = await createStore({
      ...bookFiles,
      [`${bookId}/photo.jpg`]: 'photo',
    });

    await libraryStore.deleteBook(bookId);

    expect(await fs.readdir(path.join(folderPath, bookId))).toEqual(['photo.jpg']);
    expect((await libraryStore.readLibrary()).books).toEqual([]);
  });

  it('leaves a usable book when one of its files cannot be deleted', async () => {
    const { folderPath, libraryStore } = await createStore({ [`${bookId}/book.json`]: bookText });
    const lockedFilePath = path.join(folderPath, bookId, 'data', 'cccccccc.txt');
    // A folder cannot be deleted like a file.
    await fs.mkdir(lockedFilePath, { recursive: true });

    await expect(libraryStore.deleteBook(bookId)).rejects.toThrow();
    const { name, notes } = JSON.parse(
      await fs.readFile(path.join(folderPath, bookId, 'book.json'), 'utf8'),
    ) as AvailableBook;
    expect({ name, notes }).toEqual({ name: 'Work', notes: [] });

    await fs.rmdir(lockedFilePath);
    await libraryStore.deleteBook(bookId);
    expect(await fs.readdir(folderPath)).toEqual([]);
  });

  it('rejects identifiers that are not file names of the library', async () => {
    const { libraryStore } = await createStore();

    await expect(libraryStore.deleteBook('..')).rejects.toThrow('Invalid identifier');
    await expect(libraryStore.writeNote(bookId, '../../x', '', null)).rejects.toThrow(
      'Invalid identifier',
    );
  });
});

describe('changing notes', () => {
  it('creates a note at the given position', async () => {
    const { folderPath, libraryStore } = await createStore();
    const { noteId, book } = await libraryStore.createNote(bookId, 'New', {
      parentId: 'aaaaaaaa',
      index: 0,
    });

    expect(describeNotes(book.notes)).toBe('A(New B) C');
    expect(await readOnlyBook(libraryStore)).toEqual(book);
    expect(await fs.readFile(path.join(folderPath, bookId, 'data', `${noteId}.txt`), 'utf8')).toBe(
      '',
    );
  });

  it('does not lose parallel changes', async () => {
    const { libraryStore } = await createStore();
    const names = Array.from({ length: 20 }, (_value, i) => `N${i}`);

    await Promise.all(
      names.map((name) => libraryStore.createNote(bookId, name, { parentId: null, index: 100 })),
    );

    expect(describeNotes((await readOnlyBook(libraryStore)).notes)).toBe(
      `A(B) C ${names.join(' ')}`,
    );
  });

  it('renames and moves notes', async () => {
    const { libraryStore } = await createStore();

    expect(describeNotes((await libraryStore.renameNote(bookId, 'bbbbbbbb', 'X')).notes)).toBe(
      'A(X) C',
    );
    expect(
      describeNotes(
        (await libraryStore.moveNote(bookId, 'aaaaaaaa', { parentId: 'cccccccc', index: 0 })).notes,
      ),
    ).toBe('C(A(X))');
    expect(
      describeNotes(
        (await libraryStore.moveNote(bookId, 'bbbbbbbb', { parentId: null, index: 0 })).notes,
      ),
    ).toBe('X C(A)');
  });

  it('does not move a note into itself', async () => {
    const { libraryStore } = await createStore();
    const position = { parentId: 'bbbbbbbb', index: 0 };

    await expect(libraryStore.moveNote(bookId, 'aaaaaaaa', position)).rejects.toThrow('itself');
    expect(describeNotes((await readOnlyBook(libraryStore)).notes)).toBe('A(B) C');
  });

  it('deletes a note with its nested notes', async () => {
    const { folderPath, libraryStore } = await createStore();

    expect(describeNotes((await libraryStore.deleteNote(bookId, 'aaaaaaaa')).notes)).toBe('C');
    expect(await fs.readdir(path.join(folderPath, bookId, 'data'))).toEqual(['cccccccc.txt']);
  });
});

describe('writing notes', () => {
  it('writes the text when the file has not changed', async () => {
    const { folderPath, libraryStore } = await createStore();

    expect(await libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', 'Text A\n')).toEqual({
      status: 'written',
    });
    expect(await fs.readFile(path.join(folderPath, bookId, 'data/aaaaaaaa.txt'), 'utf8')).toBe(
      'New\n',
    );
  });

  it('reports a conflict and keeps the changed file', async () => {
    const { folderPath, libraryStore } = await createStore();
    const filePath = path.join(folderPath, bookId, 'data/aaaaaaaa.txt');
    await fs.writeFile(filePath, 'External\n');

    expect(await libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', 'Text A\n')).toEqual({
      status: 'conflict',
      content: { status: 'available', text: 'External\n' },
    });
    expect(await fs.readFile(filePath, 'utf8')).toBe('External\n');
  });

  it('recreates a missing file only when it is expected to be missing', async () => {
    const { folderPath, libraryStore } = await createStore();
    const filePath = path.join(folderPath, bookId, 'data/aaaaaaaa.txt');
    await fs.rm(filePath);

    expect(await libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', 'Text A\n')).toEqual({
      status: 'conflict',
      content: { status: 'missing' },
    });
    expect(await libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', null)).toEqual({
      status: 'written',
    });
  });

  it('writes notes of a damaged book, but not of a newer format', async () => {
    const { libraryStore } = await createStore({
      'aaaaaaaa/book.json': '{ damaged',
      'aaaaaaaa/data/k3f9x2ab.txt': 'Old\n',
      'bbbbbbbb/book.json': '{ "formatVersion": 3 }',
      'bbbbbbbb/data/k3f9x2ab.txt': 'Old\n',
    });

    expect(await libraryStore.writeNote('aaaaaaaa', 'k3f9x2ab', 'New\n', 'Old\n')).toEqual({
      status: 'written',
    });
    await expect(libraryStore.writeNote('bbbbbbbb', 'k3f9x2ab', 'New\n', 'Old\n')).rejects.toThrow(
      'newer version of the application',
    );
  });
});

describe('format version of a book', () => {
  const linkText = '<a href="bbbbbbbb">B</a>\n';

  async function readFormatVersion(folderPath: string): Promise<unknown> {
    const text = await fs.readFile(path.join(folderPath, bookId, 'book.json'), 'utf8');

    return (JSON.parse(text) as { formatVersion: unknown }).formatVersion;
  }

  it('is raised with the first link and never goes down', async () => {
    const { folderPath, libraryStore } = await createStore();
    await libraryStore.writeNote(bookId, 'aaaaaaaa', '&lt;a href="bbbbbbbb">\n', 'Text A\n');
    expect(await fs.readFile(path.join(folderPath, bookId, 'book.json'), 'utf8')).toBe(bookText);

    await libraryStore.writeNote(bookId, 'cccccccc', linkText, 'Text C\n');
    expect(await readFormatVersion(folderPath)).toBe(2);
    const book = await readOnlyBook(libraryStore);
    expect(book.name).toBe('Work');
    expect(describeNotes(book.notes)).toBe('A(B) C');

    await libraryStore.writeNote(bookId, 'cccccccc', 'No links\n', linkText);
    await libraryStore.renameBook(bookId, 'Renamed');
    expect(await readFormatVersion(folderPath)).toBe(2);
  });

  it('stays as it was when the note is not written', async () => {
    const { folderPath, libraryStore } = await createStore();
    const result = await libraryStore.writeNote(bookId, 'aaaaaaaa', linkText, 'Outdated\n');

    expect(result.status).toBe('conflict');
    expect(await readFormatVersion(folderPath)).toBe(1);
  });

  it.runIf(process.platform === 'win32')(
    'is raised before the note, so a failure never leaves a link in the old format',
    async () => {
      const { folderPath, libraryStore } = await createStore();
      const bookFilePath = path.join(folderPath, bookId, 'book.json');
      await fs.chmod(bookFilePath, 0o444);

      await expect(
        libraryStore.writeNote(bookId, 'aaaaaaaa', linkText, 'Text A\n'),
      ).rejects.toThrow('EPERM');
      expect(await fs.readFile(path.join(folderPath, bookId, 'data/aaaaaaaa.txt'), 'utf8')).toBe(
        'Text A\n',
      );

      await fs.chmod(bookFilePath, 0o666);
      await libraryStore.writeNote(bookId, 'aaaaaaaa', linkText, 'Text A\n');
      expect(await readFormatVersion(folderPath)).toBe(2);
    },
  );

  it('is right for restored notes', async () => {
    const names = { bookName: 'Work', noteName: 'A' };
    const { folderPath, libraryStore } = await createStore();
    await libraryStore.deleteNote(bookId, 'cccccccc');
    await libraryStore.restoreNote(bookId, 'cccccccc', linkText, names);
    expect(await readFormatVersion(folderPath)).toBe(2);

    await fs.rm(path.join(folderPath, bookId), { recursive: true });
    await libraryStore.restoreNote(bookId, 'cccccccc', linkText, names);
    expect(await readFormatVersion(folderPath)).toBe(2);
  });

  it('does not touch a damaged book.json', async () => {
    const { folderPath, libraryStore } = await createStore({
      ...bookFiles,
      [`${bookId}/book.json`]: '{ damaged',
    });
    await libraryStore.writeNote(bookId, 'aaaaaaaa', linkText, 'Text A\n');

    expect(await fs.readFile(path.join(folderPath, bookId, 'book.json'), 'utf8')).toBe('{ damaged');
  });
});

describe('failures of the disk', () => {
  it.runIf(process.platform === 'win32')(
    'keeps the old file when it cannot be replaced, and writes it later',
    async () => {
      const { folderPath, libraryStore } = await createStore();
      const filePath = path.join(folderPath, bookId, 'data/aaaaaaaa.txt');
      // Windows does not replace a read-only file, just like one that another program uses.
      await fs.chmod(filePath, 0o444);

      await expect(libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', 'Text A\n')).rejects.toThrow(
        'EPERM',
      );
      expect(await fs.readFile(filePath, 'utf8')).toBe('Text A\n');
      expect(await fs.readdir(path.dirname(filePath))).toHaveLength(3);

      await fs.chmod(filePath, 0o666);
      expect(await libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', 'Text A\n')).toEqual({
        status: 'written',
      });
      expect(await fs.readFile(filePath, 'utf8')).toBe('New\n');
    },
  );

  it('reports a missing library folder and never creates it', async () => {
    const { folderPath, libraryStore } = await createStore();
    await fs.rename(folderPath, `${folderPath}-moved`);
    const names = { bookName: 'Work', noteName: 'A' };

    for (const result of [
      libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', 'Text A\n'),
      libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', null),
      libraryStore.restoreNote(bookId, 'aaaaaaaa', 'New\n', names),
      libraryStore.readLibrary(),
    ]) {
      await expect(result).rejects.toThrow('does not exist');
    }

    await fs.rename(`${folderPath}-moved`, folderPath);
    expect(await libraryStore.writeNote(bookId, 'aaaaaaaa', 'New\n', 'Text A\n')).toEqual({
      status: 'written',
    });
  });
});

describe('restoring a deleted note', () => {
  const names = { bookName: 'Old work', noteName: 'Old A' };

  it('adds the note to the end of its book', async () => {
    const { folderPath, libraryStore } = await createStore();
    await libraryStore.deleteNote(bookId, 'aaaaaaaa');

    expect(await libraryStore.restoreNote(bookId, 'aaaaaaaa', 'New\n', names)).toEqual({
      status: 'written',
    });
    expect(describeNotes((await readOnlyBook(libraryStore)).notes)).toBe('C Old A');
    expect(await fs.readFile(path.join(folderPath, bookId, 'data/aaaaaaaa.txt'), 'utf8')).toBe(
      'New\n',
    );
  });

  it('creates a deleted book again', async () => {
    const { folderPath, libraryStore } = await createStore();
    await fs.rm(path.join(folderPath, bookId), { recursive: true });
    await libraryStore.restoreNote(bookId, 'aaaaaaaa', 'New\n', names);
    const book = await readOnlyBook(libraryStore);

    expect(book.name).toBe('Old work');
    expect(describeNotes(book.notes)).toBe('Old A');
  });

  it('does not overwrite an existing file', async () => {
    const { folderPath, libraryStore } = await createStore();

    expect(await libraryStore.restoreNote(bookId, 'aaaaaaaa', 'New\n', names)).toEqual({
      status: 'conflict',
      content: { status: 'available', text: 'Text A\n' },
    });
    expect(await fs.readFile(path.join(folderPath, bookId, 'data/aaaaaaaa.txt'), 'utf8')).toBe(
      'Text A\n',
    );
  });

  it('never overwrites a damaged book.json', async () => {
    const { folderPath, libraryStore } = await createStore({
      ...bookFiles,
      [`${bookId}/book.json`]: '{ damaged',
      [`${bookId}/data/aaaaaaaa.txt`]: '',
    });
    await fs.rm(path.join(folderPath, bookId, 'data/aaaaaaaa.txt'));
    await libraryStore.restoreNote(bookId, 'aaaaaaaa', 'New\n', names);

    expect(await fs.readFile(path.join(folderPath, bookId, 'book.json'), 'utf8')).toBe('{ damaged');
  });
});
