import { TestBed } from '@angular/core/testing';

import type { NoteContent } from '../../../shared/library';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { createNotes, FakeApplicationBridge } from '../testing/fake-application-bridge';
import { LibraryState } from './library-state';

const content: NoteContent = { status: 'available', text: 'Text\n' };

describe('LibraryState', () => {
  let fakeBridge: FakeApplicationBridge;
  let libraryState: LibraryState;

  beforeEach(() => {
    fakeBridge = new FakeApplicationBridge();
    fakeBridge.library = {
      folderPath: 'C:\\Library',
      books: [{ status: 'available', id: 'work', name: 'Work', notes: createNotes('a', '\tb') }],
      noteContents: { work: { a: content, b: content } },
    };
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_BRIDGE, useValue: fakeBridge.bridge }],
    });
    libraryState = TestBed.inject(LibraryState);
    libraryState.setLibrary(fakeBridge.library);
  });

  it('keeps the contents of notes when the tree changes', async () => {
    await libraryState.renameNote({ bookId: 'work', noteId: 'a' }, 'Renamed');

    expect(libraryState.findAvailableBook('work')?.notes[0]?.name).toBe('Renamed');
    expect(libraryState.getNoteContent({ bookId: 'work', noteId: 'b' })).toBe(content);
  });

  it('forgets the contents of deleted notes and books', async () => {
    await libraryState.deleteNote({ bookId: 'work', noteId: 'b' });
    expect(libraryState.noteContents()).toEqual({ work: { a: content } });

    await libraryState.deleteBook('work');
    expect(libraryState.noteContents()).toEqual({});
    expect(libraryState.books()).toEqual([]);
  });

  it('reads the library again when a changed book has a note it does not know', async () => {
    const newContent: NoteContent = { status: 'available', text: 'From outside\n' };
    fakeBridge.library = {
      ...fakeBridge.library,
      books: [{ status: 'available', id: 'work', name: 'Work', notes: createNotes('a', 'new') }],
      noteContents: { work: { a: content, new: newContent } },
    };
    await libraryState.renameBook('work', 'Renamed');

    expect(libraryState.getNoteContent({ bookId: 'work', noteId: 'new' })).toEqual(newContent);
  });

  it('stays as it was when a change fails', async () => {
    const books = libraryState.books();
    vi.spyOn(fakeBridge.bridge, 'deleteNote').mockRejectedValue(new Error('Failure'));

    await expect(libraryState.deleteNote({ bookId: 'work', noteId: 'a' })).rejects.toThrow();
    expect(libraryState.books()).toBe(books);
  });
});
