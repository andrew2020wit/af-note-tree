import { TestBed } from '@angular/core/testing';

import type { Library } from '../../../shared/library';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { LibraryState } from '../library/library-state';
import { CurrentNote } from '../note-editor/current-note';
import type { OpenNote } from '../note-editor/open-note';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { SettingsState } from '../settings/settings-state';
import { createNotes, FakeApplicationBridge } from '../testing/fake-application-bridge';
import { available, settle } from '../testing/library-fixture';
import { BookWords } from './book-words';

describe('BookWords', () => {
  const library: Library = {
    folderPath: 'C:\\Library',
    books: [
      { status: 'available', id: 'work', name: 'Work', notes: createNotes('first', 'second') },
      { status: 'available', id: 'home', name: 'Home', notes: createNotes('garden') },
    ],
    noteContents: {
      work: { first: available('One\n'), second: available('настройка\n\tнастройки\n') },
      home: { garden: available('клубника\n') },
    },
  };
  let bookWords: BookWords;
  let libraryState: LibraryState;

  async function select(bookId: string, noteId: string): Promise<OpenNote> {
    TestBed.inject(NoteTreeState).selectNote({ bookId, noteId });
    await settle();
    const note = TestBed.inject(CurrentNote).note();

    if (!note) {
      throw new Error(`The note "${noteId}" is not open`);
    }

    return note;
  }

  /** Types the word into the first node, instead of what it had before. */
  function complete(note: OpenNote, typedWord: string): string | null {
    note.typeText(typedWord, typedWord.length, typedWord.length);

    return bookWords.findCompletion(note, typedWord);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    const fakeBridge = new FakeApplicationBridge();
    fakeBridge.library = library;
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_BRIDGE, useValue: fakeBridge.bridge }],
    });
    libraryState = TestBed.inject(LibraryState);
    libraryState.setLibrary(library);
    bookWords = TestBed.inject(BookWords);
  });

  afterEach(() => vi.useRealTimers());

  it('knows words that are partly bold, but not the names of tags', async () => {
    libraryState.setNoteContent(
      { bookId: 'work', noteId: 'second' },
      available('на<b>стройка</b> <blockquote>настройка</blockquote>'),
    );
    const note = await select('work', 'first');

    expect(complete(note, 'нас')).toBe('тройка');
    expect(complete(note, 'blo')).toBeNull();
  });

  it('knows the words of all notes of the book, and of no other book', async () => {
    const note = await select('work', 'first');
    expect(complete(note, 'нас')).toBe('тройк');
    expect(complete(note, 'клу')).toBeNull();

    const otherNote = await select('home', 'garden');
    expect(complete(otherNote, 'нас')).toBeNull();
    expect(bookWords.findCompletion(note, 'нас')).toBeNull();
  });

  it('knows the names of notes', async () => {
    const note = await select('work', 'first');
    expect(complete(note, 'sec')).toBe('ond');

    await libraryState.renameNote({ bookId: 'work', noteId: 'second' }, 'Календарь');
    await settle();
    expect(complete(note, 'sec')).toBeNull();
    expect(complete(note, 'кал')).toBe('ендарь');
  });

  it('knows text that is not on disk, and forgets text that is deleted', async () => {
    const firstNote = await select('work', 'first');
    complete(firstNote, 'приложение');
    const secondNote = await select('work', 'second');
    expect(complete(secondNote, 'при')).toBe('ложение');
    // The typed text has replaced «настройка», and one form remains.
    expect(complete(secondNote, 'нас')).toBe('тройки');

    await select('work', 'first');
    expect(complete(firstNote, 'другое')).toBeNull();
    expect(complete(firstNote, 'при')).toBeNull();
  });

  it('follows files that were changed or deleted outside', async () => {
    const note = await select('work', 'first');
    libraryState.setNoteContent({ bookId: 'work', noteId: 'second' }, available('клавиша\n'));
    await settle();
    expect(complete(note, 'нас')).toBeNull();
    expect(complete(note, 'кла')).toBe('виша');

    libraryState.setNoteContent({ bookId: 'work', noteId: 'second' }, { status: 'missing' });
    await settle();
    expect(complete(note, 'кла')).toBeNull();
  });

  it('does not keep the words of another library with the same books', async () => {
    const note = await select('work', 'first');
    expect(complete(note, 'нас')).toBe('тройк');

    libraryState.setLibrary({
      ...library,
      folderPath: 'C:\\Copy',
      noteContents: {
        ...library.noteContents,
        work: { first: available('One\n'), second: available('клавиша\n') },
      },
    });
    TestBed.tick();
    // Nothing has been counted yet, and the old words are not there already.
    expect(complete(note, 'нас')).toBeNull();
    await settle();
    expect(complete(note, 'кла')).toBe('виша');
  });

  it('counts a large book in portions, and stops when it is switched off', async () => {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (time += 3));
    TestBed.inject(NoteTreeState).selectNote({ bookId: 'work', noteId: 'first' });

    for (let i = 0; i < 5; i++) {
      TestBed.tick();
    }

    const note = TestBed.inject(CurrentNote).note()!;
    vi.advanceTimersToNextTimer();
    expect(complete(note, 'нас')).toBeNull();
    vi.advanceTimersByTime(10);
    expect(complete(note, 'нас')).toBe('тройк');

    await TestBed.inject(SettingsState).change({ isWordCompletionEnabled: false });
    await settle();
    expect(complete(note, 'нас')).toBeNull();

    await TestBed.inject(SettingsState).change({ isWordCompletionEnabled: true });
    TestBed.tick();
    vi.advanceTimersByTime(10);
    expect(complete(note, 'нас')).toBe('тройк');
  });
});
