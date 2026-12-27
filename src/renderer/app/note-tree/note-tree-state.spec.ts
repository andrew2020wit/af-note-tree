import { TestBed } from '@angular/core/testing';

import type { Library, NoteContent } from '../../../shared/library';
import { defaultLocalState } from '../../../shared/settings';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { Confirmation } from '../confirmation/confirmation';
import { LibraryOpener } from '../library/library-opener';
import { LibraryState } from '../library/library-state';
import { OpenNotes } from '../note-editor/open-notes';
import { Notices } from '../notices/notices';
import { createNotes, FakeApplicationBridge } from '../testing/fake-application-bridge';
import { NoteTreeState } from './note-tree-state';

const available: NoteContent = { status: 'available', text: '' };

function createLibrary(): Library {
  return {
    folderPath: 'C:\\Library',
    books: [
      { status: 'available', id: 'work', name: 'Work', notes: createNotes('a', '\tb', 'c', 'd') },
      { status: 'available', id: 'home', name: 'Home', notes: [] },
      { status: 'unreadable', id: 'lost', problem: 'missingBookFile' },
    ],
    noteContents: {
      work: { a: available, b: available, c: { status: 'missing' }, d: { status: 'unreadable' } },
      home: {},
    },
  };
}

describe('NoteTreeState', () => {
  let fakeBridge: FakeApplicationBridge;
  let noteTreeState: NoteTreeState;

  /** Rows with `*` for the selected one and `+` for a collapsed one with children. */
  function describeRows(): string[] {
    const selectedKey = noteTreeState.selectedRow()?.key;

    return noteTreeState.rows().map((row) => {
      const collapsedMark = row.childCount > 0 && !row.isExpanded ? '+' : '';
      const selectedMark = row.key === selectedKey ? '*' : '';

      return '\t'.repeat(row.level - 1) + row.name + collapsedMark + selectedMark;
    });
  }

  function selectRow(name: string): void {
    const foundRow = noteTreeState.rows().find((row) => row.name === name);

    if (!foundRow) {
      throw new Error(`There is no visible row "${name}"`);
    }

    noteTreeState.selectRow(foundRow);
  }

  async function open(): Promise<void> {
    await TestBed.inject(LibraryOpener).start();
    noteTreeState = TestBed.inject(NoteTreeState);
    noteTreeState.restore();
  }

  beforeEach(() => {
    fakeBridge = new FakeApplicationBridge();
    fakeBridge.library = createLibrary();
    fakeBridge.settings = { ...fakeBridge.settings, libraryPath: 'C:\\Library' };
    fakeBridge.localState = {
      ...defaultLocalState,
      lastOpenedNote: { bookId: 'work', noteId: 'b' },
      expandedItemKeys: ['work', 'gone/note'],
    };
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_BRIDGE, useValue: fakeBridge.bridge }],
    });
  });

  it('restores the last opened note and forgets items that no longer exist', async () => {
    await open();

    expect(describeRows()).toEqual(['Home', 'lost', 'Work', '\ta', '\t\tb*', '\tc', '\td']);
    expect(fakeBridge.localState.expandedItemKeys).toEqual(['work', 'work/a']);
  });

  it('selects the first row when the last opened note is gone', async () => {
    fakeBridge.localState = {
      ...defaultLocalState,
      lastOpenedNote: { bookId: 'work', noteId: 'gone' },
    };
    await open();

    expect(describeRows()).toEqual(['Home*', 'lost', 'Work+']);
  });

  it('marks missing and unreadable items', async () => {
    await open();
    const problems = Object.fromEntries(noteTreeState.rows().map((row) => [row.name, row.problem]));

    expect(problems).toMatchObject({
      a: null,
      c: 'missingNote',
      d: 'unreadableNote',
      lost: 'missingBookFile',
    });
  });

  it('moves the selection with the arrow keys', async () => {
    await open();
    noteTreeState.collapseOrSelectParent();
    expect(describeRows()[3]).toBe('\ta*');

    noteTreeState.collapseOrSelectParent();
    expect(describeRows()).toEqual(['Home', 'lost', 'Work', '\ta+*', '\tc', '\td']);

    noteTreeState.expandOrSelectChild();
    noteTreeState.expandOrSelectChild();
    expect(describeRows()[4]).toBe('\t\tb*');

    noteTreeState.selectByOffset(-Infinity);
    expect(noteTreeState.selectedRow()?.name).toBe('Home');

    noteTreeState.selectByOffset(Infinity);
    expect(noteTreeState.selectedRow()?.name).toBe('d');
    expect(fakeBridge.localState.lastOpenedNote).toEqual({ bookId: 'work', noteId: 'd' });
  });

  it('selects the collapsed item when the selection was inside it', async () => {
    await open();
    const bookRow = noteTreeState.rows().find((row) => row.name === 'Work');
    noteTreeState.setExpanded(bookRow!, false);

    expect(describeRows()).toEqual(['Home', 'lost', 'Work+*']);
  });

  it('creates notes after the selected one, inside it, and at the end of a book', async () => {
    await open();
    selectRow('a');
    await noteTreeState.createNote(false);
    await noteTreeState.finishRename('after a');
    await noteTreeState.createNote(true);
    await noteTreeState.finishRename('nested');
    selectRow('Work');
    await noteTreeState.createNote(false);

    expect(describeRows().slice(2)).toEqual([
      'Work',
      '\ta',
      '\t\tb',
      '\tafter a',
      '\t\tnested',
      '\tc',
      '\td',
      '\tNew note*',
    ]);
    expect(noteTreeState.renamedKey()).toBe(noteTreeState.selectedRow()?.key);
    expect(TestBed.inject(LibraryState).getNoteContent(noteTreeState.selectedNote()!)).toEqual(
      available,
    );
  });

  it('tells the first name of a new note from other names', async () => {
    await open();
    selectRow('a');
    await noteTreeState.createNote(false);
    expect(noteTreeState.isNamingNewNote()).toBe(true);
    await noteTreeState.finishRename('new');
    expect(noteTreeState.isNamingNewNote()).toBe(false);

    noteTreeState.startRename();
    expect(noteTreeState.isNamingNewNote()).toBe(false);
    noteTreeState.cancelRename();

    await noteTreeState.createBook();
    expect(noteTreeState.isNamingNewNote()).toBe(false);
  });

  it('keeps books sorted after creating and renaming them', async () => {
    await open();
    await noteTreeState.createBook();
    await noteTreeState.finishRename('  Archive ');

    expect(describeRows().slice(0, 2)).toEqual(['Archive*', 'Home']);
  });

  it('keeps the old name when the new one is empty or the renaming is cancelled', async () => {
    const renameNote = vi.spyOn(fakeBridge.bridge, 'renameNote');
    await open();
    noteTreeState.startRename();
    await noteTreeState.finishRename('   ');
    expect(noteTreeState.renamedKey()).toBeNull();

    noteTreeState.startRename();
    noteTreeState.cancelRename();
    // The name field loses the focus when it disappears.
    await noteTreeState.finishRename('x');

    expect(noteTreeState.selectedRow()?.name).toBe('b');
    expect(renameNote).not.toHaveBeenCalled();
  });

  it('reports a failed renaming once and lets the user continue it', async () => {
    const renameNote = vi
      .spyOn(fakeBridge.bridge, 'renameNote')
      .mockRejectedValue(
        new Error("Error invoking remote method 'note:rename': Error: The disk is full"),
      );
    await open();
    noteTreeState.startRename();
    await Promise.all([noteTreeState.finishRename('x'), noteTreeState.finishRename('x')]);

    expect(renameNote).toHaveBeenCalledTimes(1);
    expect(noteTreeState.renamedKey()).toBe('work/b');
    expect(
      TestBed.inject(Notices)
        .notices()
        .map((notice) => notice.text),
    ).toEqual(['Could not change the name. The disk is full']);
  });

  it('starts every quick move from the result of the previous one', async () => {
    await open();
    selectRow('d');
    await Promise.all([noteTreeState.moveSelection('up'), noteTreeState.moveSelection('up')]);
    expect(describeRows().slice(3)).toEqual(['\td*', '\ta', '\t\tb', '\tc']);

    await noteTreeState.moveSelection('up');
    expect(describeRows()[3]).toBe('\td*');
  });

  it('shows a note that was nested into a collapsed one', async () => {
    await open();
    selectRow('a');
    noteTreeState.collapseOrSelectParent();
    selectRow('c');
    await noteTreeState.moveSelection('nest');

    expect(describeRows().slice(3)).toEqual(['\ta', '\t\tb', '\t\tc*', '\td']);
  });

  it('drops notes only within their book', async () => {
    await open();
    const [homeRow, , workRow, , noteRow] = noteTreeState.rows();

    expect(noteTreeState.canDropNote(noteRow!, homeRow!, 'inside')).toBe(false);
    expect(noteTreeState.canDropNote(homeRow!, workRow!, 'inside')).toBe(false);

    await noteTreeState.dropNote(noteRow!, workRow!, 'inside');
    expect(describeRows().slice(3)).toEqual(['\ta', '\tc', '\td', '\tb*']);
  });

  it('drops the text in memory of a deleted note and of the notes inside it', async () => {
    await open();
    const openNotes = TestBed.inject(OpenNotes);
    const nestedNote = { bookId: 'work', noteId: 'b' };
    openNotes.open(nestedNote);
    openNotes.find(nestedNote)?.typeText('Text', 4, 4);
    selectRow('a');
    const deletion = noteTreeState.deleteSelection();
    expect(openNotes.changedNotes()).toHaveLength(1);

    TestBed.inject(Confirmation).answer(true);
    await deletion;
    expect(openNotes.changedNotes()).toEqual([]);
  });

  it('deletes only after a confirmation and selects a neighbor', async () => {
    await open();
    const confirmation = TestBed.inject(Confirmation);
    selectRow('a');

    const cancelledDeletion = noteTreeState.deleteSelection();
    expect(confirmation.request()).toEqual({
      title: 'Delete the note “a”?',
      text: '1 note inside it will be deleted too. This cannot be undone.',
      confirmLabel: 'Delete 2 notes',
      isDestructive: true,
    });
    confirmation.answer(false);
    await cancelledDeletion;
    expect(noteTreeState.selectedRow()?.name).toBe('a');

    const confirmedDeletion = noteTreeState.deleteSelection();
    confirmation.answer(true);
    await confirmedDeletion;
    expect(describeRows().slice(2)).toEqual(['Work', '\tc*', '\td']);
  });

  it('selects a neighbor of the place where a note was moved just before its deletion', async () => {
    await open();
    selectRow('d');
    const move = noteTreeState.moveSelection('up');
    const deletion = noteTreeState.deleteSelection();
    TestBed.inject(Confirmation).answer(true);
    await Promise.all([move, deletion]);

    expect(describeRows().slice(3)).toEqual(['\ta', '\t\tb', '\tc*']);
  });

  it('does not change a book that cannot be read', async () => {
    await open();
    selectRow('lost');
    await noteTreeState.createNote(false);
    noteTreeState.startRename();
    await noteTreeState.deleteSelection();

    expect(noteTreeState.canChangeSelection()).toBe(false);
    expect(noteTreeState.renamedKey()).toBeNull();
    expect(TestBed.inject(Confirmation).request()).toBeNull();
    expect(describeRows()[1]).toBe('lost*');
  });
});
