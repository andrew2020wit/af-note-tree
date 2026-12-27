import { TestBed } from '@angular/core/testing';

import type { Library, OpenLibraryResult } from '../../../shared/library';
import { Confirmation } from '../confirmation/confirmation';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { Notices } from '../notices/notices';
import { FullSave } from '../saving/full-save';
import { UnsavedChanges } from '../saving/unsaved-changes';
import { LibrarySearch } from '../search/library-search';
import {
  available,
  bookId,
  createReference,
  LibraryFixture,
  settle,
} from '../testing/library-fixture';
import { createNotes } from '../testing/fake-application-bridge';
import { LibraryChange } from './library-change';

const newFolderPath = 'D:\\Other';

/** A copy of the first library with the same ids, but with other text. */
const newLibrary: Library = {
  folderPath: newFolderPath,
  books: [{ status: 'available', id: bookId, name: 'Copy', notes: createNotes('a') }],
  noteContents: { [bookId]: { a: available('copy of a\n') } },
};

describe('LibraryChange', () => {
  let fixture: LibraryFixture;
  let libraryChange: LibraryChange;
  let calls: string[];
  let results: OpenLibraryResult[];

  function getNotices(): string[] {
    return TestBed.inject(Notices)
      .notices()
      .map((notice) => notice.text);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = new LibraryFixture();
    libraryChange = TestBed.inject(LibraryChange);
    TestBed.inject(NoteTreeState).restore();
    calls = [];
    results = [{ status: 'opened', library: newLibrary }];
    const { fakeBridge } = fixture;
    fakeBridge.chosenFolderPath = newFolderPath;
    const writeNote = vi.spyOn(fakeBridge.bridge, 'writeNote');
    writeNote.mockImplementationOnce((note, ...otherArguments) => {
      calls.push('write');

      return fakeBridge.bridge.writeNote(note, ...otherArguments);
    });
    fakeBridge.bridge.openLibrary = (folderPath, isConfirmed) => {
      calls.push(`open ${folderPath} ${isConfirmed}`);
      const result = results.shift();

      return result ? Promise.resolve(result) : Promise.reject(new Error('Access is denied'));
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes everything first and leaves nothing of the old library', async () => {
    const note = fixture.open('a');
    fixture.type(note, 'changed');
    const librarySearch = TestBed.inject(LibrarySearch);
    librarySearch.setQuery('changed');
    await libraryChange.chooseFolder();

    expect(calls).toEqual(['write', `open ${newFolderPath} false`]);
    expect(fixture.readFile('a')).toBe('changed\n');
    expect(fixture.libraryState.folderPath()).toBe(newFolderPath);
    expect(fixture.fakeBridge.settings.libraryPath).toBe(newFolderPath);
    expect(librarySearch.query()).toBe('');

    // The key of the note is the same, but the text and the undo history are not.
    const newNote = fixture.open('a');
    expect(newNote.text()).toBe('copy of a\n');
    expect(newNote.canUndo()).toBe(false);
    expect(libraryChange.isActive()).toBe(false);
  });

  it('does not open anything when some text cannot be written', async () => {
    const note = fixture.open('a');
    fixture.type(note, 'changed');
    fixture.makeWritesFail('EBUSY');
    await libraryChange.chooseFolder();

    expect(calls).toEqual([]);
    expect(fixture.libraryState.folderPath()).toBe('C:\\Library');
    expect(fixture.openNotes.find(createReference('a'))).toBe(note);
    expect(note.text()).toBe('changed\n');
    expect(getNotices().join()).toContain('The library was not changed, because some changes');
  });

  it('waits until a full save is finished', async () => {
    const { bridge } = fixture.fakeBridge;
    let finishSaving: () => void = () => undefined;
    bridge.saveLibrary = () =>
      new Promise((resolve) => {
        finishSaving = () => resolve({ status: 'committed' });
      });
    const save = TestBed.inject(FullSave).save();
    await settle();
    const change = libraryChange.chooseFolder();
    await settle();
    expect(calls).toEqual([]);

    finishSaving();
    await Promise.all([save, change]);
    expect(calls).toEqual([`open ${newFolderPath} false`]);
  });

  it.each([true, false])('asks about a folder with other files, answer: %s', async (answer) => {
    results = [{ status: 'confirmationRequired' }, { status: 'opened', library: newLibrary }];
    const change = libraryChange.chooseFolder();
    await settle();
    const confirmation = TestBed.inject(Confirmation);
    expect(confirmation.request()?.text).toContain(newFolderPath);
    expect(libraryChange.isActive()).toBe(true);

    confirmation.answer(answer);
    await change;
    expect(calls).toEqual([
      `open ${newFolderPath} false`,
      ...(answer ? [`open ${newFolderPath} true`] : []),
    ]);
    expect(fixture.libraryState.folderPath()).toBe(answer ? newFolderPath : 'C:\\Library');
    expect(getNotices()).toEqual([]);
  });

  it.each([
    { result: [{ status: 'folderMissing' } as const], text: 'was not found' },
    { result: [], text: 'Access is denied' },
  ])('keeps the old library after a failure: $text', async ({ result, text }) => {
    results = result;
    const note = fixture.open('a');
    await libraryChange.chooseFolder();

    expect(getNotices().join()).toContain(text);
    expect(fixture.libraryState.folderPath()).toBe('C:\\Library');
    expect(fixture.openNotes.find(createReference('a'))).toBe(note);
    expect(fixture.fakeBridge.settings.libraryPath).toBeNull();
    expect(libraryChange.isActive()).toBe(false);
  });

  it('does nothing when the same folder or none is chosen', async () => {
    for (const folderPath of [null, 'C:\\Library']) {
      fixture.fakeBridge.chosenFolderPath = folderPath;
      await libraryChange.chooseFolder();
    }

    expect(calls).toEqual([]);
  });

  it('ignores files of the old library that were read too late', async () => {
    let finishReading: (library: Library) => void = () => undefined;
    fixture.fakeBridge.bridge.readLibrary = () =>
      new Promise((resolve) => {
        finishReading = resolve;
      });
    const refresh = fixture.libraryState.refresh();
    await libraryChange.chooseFolder();
    finishReading(fixture.fakeBridge.library);
    await refresh;

    expect(fixture.libraryState.folderPath()).toBe(newFolderPath);
    expect(fixture.libraryState.books()[0]).toMatchObject({ name: 'Copy' });
  });

  it('does not mark notes because of the old library', async () => {
    const { bridge } = fixture.fakeBridge;
    const finishComparisons: (() => void)[] = [];
    bridge.findUnsavedChanges = () => {
      const noteIds: Record<string, string[]> =
        finishComparisons.length === 0 ? { [bookId]: ['a'] } : {};

      return new Promise((resolve) =>
        finishComparisons.push(() =>
          resolve({ status: 'available', hasChanges: false, noteIds, bookIds: [] }),
        ),
      );
    };
    const unsavedChanges = TestBed.inject(UnsavedChanges);
    void unsavedChanges.refresh();
    await libraryChange.chooseFolder();
    finishComparisons[0]?.();
    await settle();

    expect([...unsavedChanges.keys()]).toEqual([]);
    expect(finishComparisons).toHaveLength(2);
  });
});
