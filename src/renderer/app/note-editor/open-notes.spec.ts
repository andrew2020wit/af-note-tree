import { TestBed } from '@angular/core/testing';

import { splitNode } from '../../../core';
import type { NoteContent } from '../../../shared/library';
import type { NoteReference } from '../../../shared/settings';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { LibraryState } from '../library/library-state';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { RememberedState } from '../settings/remembered-state';
import { createNotes, FakeApplicationBridge } from '../testing/fake-application-bridge';
import { CurrentNote } from './current-note';
import type { OpenNote } from './open-note';
import { OpenNotes } from './open-notes';

const first: NoteReference = { bookId: 'work', noteId: 'first' };
const second: NoteReference = { bookId: 'work', noteId: 'second' };

describe('OpenNotes', () => {
  let fakeBridge: FakeApplicationBridge;
  let libraryState: LibraryState;
  let openNotes: OpenNotes;

  function setContents(firstContent: NoteContent, secondText = 'Second'): void {
    libraryState.setLibrary({
      folderPath: 'C:\\Library',
      books: [
        { status: 'available', id: 'work', name: 'Work', notes: createNotes('first', 'second') },
      ],
      noteContents: {
        work: { first: firstContent, second: { status: 'available', text: secondText } },
      },
    });
  }

  function setText(firstText: string): void {
    setContents({ status: 'available', text: firstText });
  }

  function open(reference: NoteReference): OpenNote {
    openNotes.open(reference);
    const openNote = openNotes.find(reference);

    if (!openNote) {
      throw new Error(`The note "${reference.noteId}" is not open`);
    }

    return openNote;
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    fakeBridge = new FakeApplicationBridge();
    fakeBridge.localState = {
      ...fakeBridge.localState,
      activeNodeIndexes: { 'work/first': 1, 'work/second': 7 },
    };
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_BRIDGE, useValue: fakeBridge.bridge }],
    });
    libraryState = TestBed.inject(LibraryState);
    openNotes = TestBed.inject(OpenNotes);
    await TestBed.inject(RememberedState).load();
    setText('A\nB\n');
  });

  afterEach(() => vi.useRealTimers());

  it('removes unknown tags without a change of the file until the user edits the note', () => {
    setText('<div onclick="run()">A</div>\n<b>B</b>\n');
    const note = open(first);
    expect(note.text()).toBe('A\n<b>B</b>\n');
    expect(note.isChanged()).toBe(false);

    note.execute(splitNode);
    note.typeText('C', 1, 1);
    expect(note.text()).toBe('A\n<b>B</b>\nC\n');
    expect(note.isChanged()).toBe(true);
  });

  it('opens a note at its last active node', () => {
    expect(open(first).state().activeNodeIndex).toBe(1);
    expect(open(second).state().activeNodeIndex).toBe(0);
  });

  it('finds changed notes with their text and the text on disk', () => {
    const openNote = open(first);
    open(second);
    expect(openNotes.changedNotes()).toEqual([]);

    openNote.typeText('B!', 2, 2);
    expect(openNotes.changedNotes()).toEqual([openNote]);
    expect(openNote.text()).toBe('A\nB!\n');
    expect(openNote.diskText()).toBe('A\nB\n');

    openNote.undo();
    expect(openNotes.changedNotes()).toEqual([]);
    expect(openNote.canRedo()).toBe(true);
  });

  it('does not count another form of the same text as a change', () => {
    setText('\uFEFFA\r\n\r\n\t\tB  ');

    expect(open(first).isChanged()).toBe(false);
  });

  it('does not count an empty node as a change', () => {
    const openNote = open(first);
    openNote.execute(splitNode);

    expect(openNote.state().nodes).toHaveLength(3);
    expect(openNote.isChanged()).toBe(false);
  });

  it('keeps changes and undo history when the files are read again', () => {
    const openNote = open(first);
    openNote.typeText('B!', 2, 2);
    setText('Other text');

    expect(open(first)).toBe(openNote);
    expect(openNote.canUndo()).toBe(true);
    expect(openNote.diskText()).toBe('A\nB\n');
  });

  it('takes the new text from the disk when there are no changes', () => {
    const openNote = open(first);
    setText('A\nB\n');
    expect(open(first)).toBe(openNote);

    setText('X\nY\nZ');
    expect(open(first).text()).toBe('X\nY\nZ\n');
  });

  it('does not open a note without a readable file', () => {
    setContents({ status: 'missing' });
    openNotes.open(first);

    expect(openNotes.find(first)).toBeNull();
  });

  describe('with the note selected in the tree', () => {
    let currentNote: CurrentNote;
    let noteTreeState: NoteTreeState;

    function selectNote(noteId: string): void {
      const foundRow = noteTreeState.rows().find((row) => row.noteId === noteId);

      if (!foundRow) {
        throw new Error(`There is no visible note "${noteId}"`);
      }

      noteTreeState.selectRow(foundRow);
      TestBed.tick();
    }

    beforeEach(() => {
      noteTreeState = TestBed.inject(NoteTreeState);
      const [bookRow] = noteTreeState.rows();

      if (bookRow) {
        noteTreeState.setExpanded(bookRow, true);
      }

      currentNote = TestBed.inject(CurrentNote);
      selectNote('first');
    });

    it('keeps the text and undo history while another note is open', () => {
      const openNote = currentNote.note();
      openNote?.typeText('B!', 2, 2);
      selectNote('second');
      expect(currentNote.note()?.text()).toBe('Second\n');

      selectNote('first');
      expect(currentNote.note()).toBe(openNote);
      expect(currentNote.note()?.text()).toBe('A\nB!\n');
    });

    it('remembers the active node after a delay', () => {
      currentNote.note()?.execute(splitNode);
      currentNote.note()?.typeText('C', 1, 1);
      TestBed.tick();
      expect(fakeBridge.localState.activeNodeIndexes).toMatchObject({ 'work/first': 1 });

      vi.runAllTimers();
      expect(fakeBridge.localState.activeNodeIndexes).toEqual({
        'work/first': 2,
        'work/second': 7,
      });
    });

    it('remembers the active node at once when the window loses the focus or closes', () => {
      currentNote.note()?.execute((state) => ({ ...state, activeNodeIndex: 0 }));
      TestBed.tick();
      window.dispatchEvent(new Event('pagehide'));

      expect(fakeBridge.localState.activeNodeIndexes['work/first']).toBe(0);
    });

    it('hides the note when its file disappears, but never its changes', () => {
      const openNote = currentNote.note();
      setContents({ status: 'missing' });
      TestBed.tick();
      expect(currentNote.note()).toBeNull();

      openNote?.typeText('B!', 2, 2);
      TestBed.tick();
      expect(currentNote.note()).toBe(openNote);
    });
  });
});
