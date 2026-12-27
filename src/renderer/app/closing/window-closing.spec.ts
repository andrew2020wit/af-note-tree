import { TestBed } from '@angular/core/testing';

import { LibraryFixture, settle } from '../testing/library-fixture';
import type { OpenNote } from '../note-editor/open-note';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { ConflictResolver } from '../saving/conflict-resolver';
import { NoteConflicts } from '../saving/note-conflicts';
import { WindowClosing } from './window-closing';

describe('WindowClosing', () => {
  let library: LibraryFixture;
  let windowClosing: WindowClosing;
  let note: OpenNote;

  async function requestClose(): Promise<void> {
    library.fakeBridge.requestClose();
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    library = new LibraryFixture();
    windowClosing = TestBed.inject(WindowClosing);
    note = library.open('a');
    TestBed.tick();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('closes at once when there is nothing to write', async () => {
    await requestClose();

    expect(library.fakeBridge.isWindowClosed).toBe(true);
  });

  it('writes all changed notes first', async () => {
    library.type(note, 'mine');
    library.type(library.open('b'), 'mine too');
    expect(library.fakeBridge.hasUnwrittenText).toBe(true);

    await requestClose();
    expect(library.readFile('a')).toBe('mine\n');
    expect(library.readFile('b')).toBe('mine too\n');
    expect(library.fakeBridge.isWindowClosed).toBe(true);
    expect(library.fakeBridge.hasUnwrittenText).toBe(false);
  });

  it('accepts text that is still in an input field', async () => {
    const input = document.createElement('input');
    input.addEventListener('blur', () => note.typeText('finished', 8, 8));
    document.body.append(input);
    input.focus();
    await requestClose();

    expect(library.readFile('a')).toBe('finished\n');
    expect(library.fakeBridge.isWindowClosed).toBe(true);
  });

  it('waits for a write that has already started and for text typed after it', async () => {
    const writeNote = library.fakeBridge.bridge.writeNote.bind(library.fakeBridge.bridge);
    let finishWrite: () => void = () => undefined;
    vi.spyOn(library.fakeBridge.bridge, 'writeNote').mockImplementationOnce(
      async (...writeArguments) => {
        await new Promise<void>((resolve) => (finishWrite = resolve));

        return writeNote(...writeArguments);
      },
    );
    library.type(note, 'mine');
    await requestClose();
    note.typeText('mine and more', 13, 13);
    await vi.advanceTimersByTimeAsync(1500);
    expect(library.fakeBridge.isWindowClosed).toBe(false);
    expect(windowClosing.closingState()).toEqual({ status: 'saving', isSlow: true });

    finishWrite();
    await settle();
    expect(library.readFile('a')).toBe('mine and more\n');
    expect(library.fakeBridge.isWindowClosed).toBe(true);
  });

  it('stays open after a failure and closes when a new attempt succeeds', async () => {
    const writeNote = library.fakeBridge.bridge.writeNote.bind(library.fakeBridge.bridge);
    library.makeWritesFail('Failure');
    library.type(note, 'mine');
    await requestClose();

    expect(library.fakeBridge.isWindowClosed).toBe(false);
    expect(windowClosing.closingState()).toEqual({
      status: 'failed',
      problems: [{ subject: 'The note “a” in the book “Work”', details: 'Failure' }],
    });

    windowClosing.stay();
    expect(windowClosing.isClosing()).toBe(false);
    expect(note.text()).toBe('mine\n');

    await requestClose();
    library.fakeBridge.bridge.writeNote = writeNote;
    await windowClosing.retry();
    expect(library.readFile('a')).toBe('mine\n');
    expect(library.fakeBridge.isWindowClosed).toBe(true);
  });

  it('closes without saving only when the user wants it', async () => {
    library.makeWritesFail('Failure');
    library.type(note, 'mine');
    await requestClose();
    windowClosing.closeWithoutSaving();

    expect(library.readFile('a')).toBe('a\n');
    expect(library.fakeBridge.isWindowClosed).toBe(true);
  });

  it('never hangs on a disk that does not answer', async () => {
    library.fakeBridge.bridge.writeNote = () => new Promise(() => undefined);
    library.type(note, 'mine');
    await requestClose();
    await vi.advanceTimersByTimeAsync(1000);
    windowClosing.stay();
    await vi.advanceTimersByTimeAsync(5000);
    expect(windowClosing.closingState()).toEqual({ status: 'idle' });

    await requestClose();
    windowClosing.closeWithoutSaving();
    expect(library.fakeBridge.isWindowClosed).toBe(true);
  });

  it('does not close after the user has decided to stay', async () => {
    const writeNote = library.fakeBridge.bridge.writeNote.bind(library.fakeBridge.bridge);
    let finishWrite: () => void = () => undefined;
    library.fakeBridge.bridge.writeNote = async (...writeArguments) => {
      await new Promise<void>((resolve) => (finishWrite = resolve));

      return writeNote(...writeArguments);
    };
    library.type(note, 'mine');
    await requestClose();
    windowClosing.stay();
    finishWrite();
    await settle();

    expect(library.readFile('a')).toBe('mine\n');
    expect(library.fakeBridge.isWindowClosed).toBe(false);
  });

  it('asks about a conflict and closes after the decision', async () => {
    library.type(note, 'mine');
    library.changeFile('a', 'outside\n');
    await requestClose();
    expect(library.fakeBridge.isWindowClosed).toBe(false);

    const [conflict] = TestBed.inject(NoteConflicts).conflicts();
    TestBed.inject(ConflictResolver).keepDiskVersion(conflict!);
    await settle();
    expect(library.readFile('a')).toBe('outside\n');
    expect(library.fakeBridge.isWindowClosed).toBe(true);
  });

  it('does not lose a new name that could not be written', async () => {
    const renameNote = library.fakeBridge.bridge.renameNote.bind(library.fakeBridge.bridge);
    library.fakeBridge.bridge.renameNote = () => Promise.reject(new Error('Failure'));
    const noteTreeState = TestBed.inject(NoteTreeState);
    noteTreeState.selectNote(note.reference);
    noteTreeState.startRename();
    void noteTreeState.finishRename('New name');
    await requestClose();
    expect(windowClosing.closingState()).toMatchObject({
      problems: [{ subject: 'The new name “New name”' }],
    });

    library.fakeBridge.bridge.renameNote = renameNote;
    await windowClosing.retry();
    expect(library.libraryState.findNoteNames(note.reference).noteName).toBe('New name');
    expect(library.fakeBridge.isWindowClosed).toBe(true);
  });
});
