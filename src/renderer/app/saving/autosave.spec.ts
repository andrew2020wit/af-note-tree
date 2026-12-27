import { TestBed } from '@angular/core/testing';

import type { WriteNoteResult } from '../../../shared/library';
import { Notices } from '../notices/notices';
import { LibraryFixture, settle } from '../testing/library-fixture';
import { Autosave } from './autosave';
import { NoteWriter } from './note-writer';

describe('Autosave', () => {
  let library: LibraryFixture;

  function getNoticeTexts(): string[] {
    return TestBed.inject(Notices)
      .notices()
      .map((notice) => notice.text);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    library = new LibraryFixture();
    TestBed.inject(Autosave);
  });

  afterEach(() => vi.useRealTimers());

  it('writes the text after a pause in typing', async () => {
    const note = library.open('a');
    library.type(note, 'a1');
    await vi.advanceTimersByTimeAsync(1400);
    library.type(note, 'a12');
    await vi.advanceTimersByTimeAsync(1400);
    expect(library.readFile('a')).toBe('a\n');

    await vi.advanceTimersByTimeAsync(200);
    expect(library.readFile('a')).toBe('a12\n');
    expect(note.isChanged()).toBe(false);
    expect(note.canUndo()).toBe(true);
    // Otherwise the note would be opened again from the disk and lose its undo history.
    expect(library.open('a')).toBe(note);
  });

  it('writes during continuous typing', async () => {
    const note = library.open('a');
    let text = 'a';

    for (let i = 0; i < 60; i++) {
      text += 'x';
      library.type(note, text);
      await vi.advanceTimersByTimeAsync(100);
    }

    expect(library.readFile('a').length).toBeGreaterThan(45);
  });

  it('writes at once when the window loses the focus', async () => {
    library.type(library.open('a'), 'a1');
    library.type(library.open('b'), 'b1');
    window.dispatchEvent(new Event('blur'));
    await settle();

    expect(library.readFile('a')).toBe('a1\n');
    expect(library.readFile('b')).toBe('b1\n');
  });

  it('writes the undone text back', async () => {
    const note = library.open('a');
    library.type(note, 'a1');
    await vi.advanceTimersByTimeAsync(2000);
    note.undo();
    TestBed.tick();
    expect(note.isChanged()).toBe(true);

    await vi.advanceTimersByTimeAsync(2000);
    expect(library.readFile('a')).toBe('a\n');
  });

  it('does not lose text typed during a write', async () => {
    const writeNote = library.fakeBridge.bridge.writeNote.bind(library.fakeBridge.bridge);
    const finishWrites: (() => void)[] = [];
    library.fakeBridge.bridge.writeNote = async (...writeArguments): Promise<WriteNoteResult> => {
      await new Promise<void>((resolve) => finishWrites.push(resolve));

      return writeNote(...writeArguments);
    };
    const note = library.open('a');
    library.type(note, 'a1');
    await vi.advanceTimersByTimeAsync(1600);
    library.type(note, 'a12');
    finishWrites[0]?.();
    await settle();

    expect(library.readFile('a')).toBe('a1\n');
    expect(note.text()).toBe('a12\n');
    expect(note.isChanged()).toBe(true);

    await vi.advanceTimersByTimeAsync(1600);
    finishWrites[1]?.();
    await settle();
    expect(library.readFile('a')).toBe('a12\n');
    expect(note.isChanged()).toBe(false);
  });

  it('keeps the text after a failure, tells about it and tries again', async () => {
    const writeNote = library.fakeBridge.bridge.writeNote.bind(library.fakeBridge.bridge);
    library.makeWritesFail("EBUSY: resource busy or locked, rename '.a.txt.a1b2c3d4.tmp'");
    const note = library.open('a');
    library.type(note, 'a1');
    await vi.advanceTimersByTimeAsync(1600);

    expect(note.text()).toBe('a1\n');
    expect(TestBed.inject(NoteWriter).failedNotes()).toEqual([note]);
    expect(getNoticeTexts()).toHaveLength(1);
    expect(getNoticeTexts()[0]).toContain('the note “a”');
    expect(getNoticeTexts()[0]).toContain('EBUSY');

    // A closed message does not come back after every attempt.
    TestBed.inject(Notices).dismiss(TestBed.inject(Notices).notices()[0]?.id ?? 0);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(getNoticeTexts()).toEqual([]);

    library.fakeBridge.bridge.writeNote = writeNote;
    await vi.advanceTimersByTimeAsync(5000);
    expect(library.readFile('a')).toBe('a1\n');
    expect(TestBed.inject(NoteWriter).failedNotes()).toEqual([]);
  });

  it('removes the message when the text is written', async () => {
    const writeNote = library.fakeBridge.bridge.writeNote.bind(library.fakeBridge.bridge);
    library.makeWritesFail('Failure');
    library.type(library.open('a'), 'a1');
    await vi.advanceTimersByTimeAsync(1600);
    expect(getNoticeTexts()).toHaveLength(1);

    library.fakeBridge.bridge.writeNote = writeNote;
    await vi.advanceTimersByTimeAsync(5000);
    await settle();
    expect(getNoticeTexts()).toEqual([]);
  });

  it('forgets the failure when the change is undone', async () => {
    library.makeWritesFail('Failure');
    const note = library.open('a');
    library.type(note, 'a1');
    await vi.advanceTimersByTimeAsync(1600);
    note.undo();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(5000);
    note.redo();
    TestBed.tick();

    expect(TestBed.inject(NoteWriter).failedNotes()).toEqual([]);
  });

  it('writes other notes when one of them fails', async () => {
    const writeNote = library.fakeBridge.bridge.writeNote.bind(library.fakeBridge.bridge);
    library.fakeBridge.bridge.writeNote = (bookId, noteId, ...rest) =>
      noteId === 'a' ? Promise.reject(new Error('Failure')) : writeNote(bookId, noteId, ...rest);
    library.type(library.open('a'), 'a1');
    library.type(library.open('b'), 'b1');
    await vi.advanceTimersByTimeAsync(1600);

    expect(library.readFile('b')).toBe('b1\n');
  });

  it('ignores the result for a note deleted during its write', async () => {
    const note = library.open('a');
    library.type(note, 'a1');
    library.fakeBridge.bridge.writeNote = () => {
      library.openNotes.forget([note.reference]);

      return Promise.resolve({ status: 'conflict', content: { status: 'missing' } });
    };
    await vi.advanceTimersByTimeAsync(1600);

    expect(library.libraryState.getNoteContent(note.reference)?.status).toBe('available');
  });
});
