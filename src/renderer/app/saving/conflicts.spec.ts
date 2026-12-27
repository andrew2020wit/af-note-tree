import { TestBed } from '@angular/core/testing';

import { Notices } from '../notices/notices';
import type { OpenNote } from '../note-editor/open-note';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { createReference, LibraryFixture, settle } from '../testing/library-fixture';
import { Autosave } from './autosave';
import { ConflictResolver } from './conflict-resolver';
import { LibraryRefresher } from './library-refresher';
import { type NoteConflict, NoteConflicts } from './note-conflicts';

describe('external changes', () => {
  let library: LibraryFixture;
  let conflictResolver: ConflictResolver;
  let note: OpenNote;

  async function returnToWindow(): Promise<void> {
    window.dispatchEvent(new Event('focus'));
    await settle();
  }

  function findConflicts(): NoteConflict[] {
    return TestBed.inject(NoteConflicts).conflicts();
  }

  function getConflict(): NoteConflict {
    const [conflict] = findConflicts();

    if (!conflict) {
      throw new Error('There is no conflict');
    }

    return conflict;
  }

  async function keepMemoryVersion(): Promise<void> {
    await conflictResolver.keepMemoryVersion(getConflict());
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    library = new LibraryFixture();
    TestBed.inject(Autosave);
    TestBed.inject(LibraryRefresher);
    conflictResolver = TestBed.inject(ConflictResolver);
    note = library.open('a');
  });

  afterEach(() => vi.useRealTimers());

  it('shows the new text of a note without changes', async () => {
    library.changeFile('a', 'outside\n');
    await returnToWindow();

    expect(findConflicts()).toEqual([]);
    expect(library.open('a').text()).toBe('outside\n');
  });

  it('asks about a note with changes and writes nothing', async () => {
    library.type(note, 'mine');
    library.changeFile('a', 'outside\n');
    await returnToWindow();

    expect(getConflict()).toMatchObject({ kind: 'changed', diskText: 'outside\n' });

    await vi.advanceTimersByTimeAsync(20_000);
    expect(library.readFile('a')).toBe('outside\n');
    expect(note.text()).toBe('mine\n');
  });

  it('finds a conflict during autosave', async () => {
    library.type(note, 'mine');
    library.changeFile('a', 'outside\n');
    await vi.advanceTimersByTimeAsync(1600);

    expect(getConflict()).toMatchObject({ kind: 'changed', diskText: 'outside\n' });
    expect(library.readFile('a')).toBe('outside\n');
  });

  it('keeps the version in memory with its undo history', async () => {
    library.type(note, 'mine');
    library.changeFile('a', 'outside\n');
    await returnToWindow();
    await keepMemoryVersion();

    expect(library.readFile('a')).toBe('mine\n');
    expect(findConflicts()).toEqual([]);
    expect(library.open('a')).toBe(note);
    expect(note.canUndo()).toBe(true);
  });

  it('keeps the version on disk', async () => {
    library.type(note, 'mine');
    library.changeFile('a', 'outside\n');
    await returnToWindow();
    conflictResolver.keepDiskVersion(getConflict());
    await vi.advanceTimersByTimeAsync(20_000);

    expect(library.readFile('a')).toBe('outside\n');
    expect(library.open('a').text()).toBe('outside\n');
    expect(findConflicts()).toEqual([]);
  });

  it('asks again when the file changes after the decision', async () => {
    library.type(note, 'mine');
    library.changeFile('a', 'outside\n');
    await returnToWindow();
    library.changeFile('a', 'outside again\n');
    await keepMemoryVersion();

    expect(library.readFile('a')).toBe('outside again\n');
    expect(getConflict().diskText).toBe('outside again\n');
  });

  it('does not ask when both versions are the same', async () => {
    library.type(note, 'same');
    library.changeFile('a', 'same\r\n');
    await returnToWindow();

    expect(findConflicts()).toEqual([]);
    expect(note.isChanged()).toBe(false);
  });

  it('forgets the conflict when the old text comes back', async () => {
    library.type(note, 'mine');
    library.changeFile('a', 'outside\n');
    await returnToWindow();
    library.changeFile('a', 'a\n');
    await returnToWindow();

    expect(findConflicts()).toEqual([]);
    expect(library.readFile('a')).toBe('mine\n');
  });

  it('asks before writing a file that has disappeared', async () => {
    library.type(note, 'mine');
    library.changeFile('a', { status: 'missing' });
    await vi.advanceTimersByTimeAsync(1600);
    expect(getConflict().kind).toBe('missing');
    expect(library.readFile('a')).toBe('(missing)');

    await keepMemoryVersion();
    expect(library.readFile('a')).toBe('mine\n');
  });

  it('restores a note deleted outside under its old name', async () => {
    library.type(note, 'mine');
    library.deleteOutside('a');
    await returnToWindow();
    expect(getConflict()).toMatchObject({
      kind: 'deleted',
      names: { bookName: 'Work', noteName: 'a' },
    });

    await keepMemoryVersion();
    expect(library.readFile('a')).toBe('mine\n');
    expect(library.libraryState.findAvailableBook('work')?.notes.map(({ name }) => name)).toEqual([
      'b',
      'a',
    ]);
    expect(note.canUndo()).toBe(true);
  });

  it('forgets a note deleted outside when the user agrees', async () => {
    const noteTreeState = TestBed.inject(NoteTreeState);
    noteTreeState.selectNote(createReference('a'));
    library.type(note, 'mine');
    library.deleteOutside('a');
    await returnToWindow();
    expect(noteTreeState.selectedRow()).toBeNull();

    conflictResolver.keepDiskVersion(getConflict());
    await settle();
    expect(findConflicts()).toEqual([]);
    expect(noteTreeState.selectedRow()?.name).toBe('Work');
  });

  it('saves the text as a new note when the file cannot be read', async () => {
    library.type(note, 'mine');
    library.changeFile('a', { status: 'unreadable' });
    await vi.advanceTimersByTimeAsync(1600);
    expect(getConflict().kind).toBe('unreadable');

    await keepMemoryVersion();
    const [firstNote, newNote] = library.libraryState.findAvailableBook('work')?.notes ?? [];
    expect(firstNote?.name).toBe('a');
    expect(newNote?.name).toBe('a (my version)');
    expect(library.readFile(newNote?.id ?? '')).toBe('mine\n');
    expect(library.readFile('a')).toBe('(unreadable)');
    expect(TestBed.inject(NoteTreeState).selectedNote()?.noteId).toBe(newNote?.id);
  });

  it('keeps asking when the decision cannot be carried out', async () => {
    library.type(note, 'mine');
    library.deleteOutside('a');
    await returnToWindow();
    library.fakeBridge.bridge.restoreNote = () => Promise.reject(new Error('Disk is gone'));
    await keepMemoryVersion();

    expect(getConflict().kind).toBe('deleted');
    expect(note.text()).toBe('mine\n');
    expect(TestBed.inject(Notices).notices()[0]?.text).toContain('Disk is gone');
  });

  it('goes on writing notes of a book whose book.json is damaged', async () => {
    library.type(note, 'mine');
    const { library: currentLibrary } = library.fakeBridge;
    library.fakeBridge.bridge.readLibrary = () =>
      Promise.resolve({
        ...currentLibrary,
        books: [{ status: 'unreadable', id: 'work', problem: 'invalidBookFile' }],
        noteContents: {},
      });
    await returnToWindow();

    expect(findConflicts()).toEqual([]);
    expect(library.readFile('a')).toBe('mine\n');
  });

  it('stays as it was when the library cannot be read', async () => {
    const readLibrary = library.fakeBridge.bridge.readLibrary.bind(library.fakeBridge.bridge);
    library.type(note, 'mine');
    library.makeWritesFail('The folder does not exist');
    library.fakeBridge.bridge.readLibrary = () => Promise.reject(new Error('No folder'));
    await returnToWindow();

    expect(library.libraryState.books()).toHaveLength(1);
    expect(note.text()).toBe('mine\n');
    expect(TestBed.inject(Notices).notices()[0]?.text).toContain('No folder');

    library.fakeBridge.bridge.readLibrary = readLibrary;
    await returnToWindow();
    expect(
      TestBed.inject(Notices)
        .notices()
        .some((notice) => notice.text.includes('No folder')),
    ).toBe(false);
  });
});
