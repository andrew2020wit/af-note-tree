import { TestBed } from '@angular/core/testing';

import { defaultLocalState, type NoteTab } from '../../../shared/settings';
import { Confirmation } from '../confirmation/confirmation';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { LibraryRefresher } from '../saving/library-refresher';
import { NoteWriter } from '../saving/note-writer';
import { RememberedState } from '../settings/remembered-state';
import { createNotes } from '../testing/fake-application-bridge';
import { available, bookId, createReference, LibraryFixture } from '../testing/library-fixture';
import { NoteTabs } from './note-tabs';
import { TabItems } from './tab-items';

describe('NoteTabs', () => {
  let libraryFixture: LibraryFixture;
  let noteTabs: NoteTabs;
  let noteTreeState: NoteTreeState;

  /** `*` marks the current tab, `~` the temporary one. */
  function describeTabs(): string {
    return noteTabs
      .tabs()
      .map((tab) => {
        const currentMark = tab === noteTabs.currentTab() ? '*' : '';

        return `${tab.isTemporary ? '~' : ''}${tab.note.noteId}${currentMark}`;
      })
      .join(' ');
  }

  function findTab(noteId: string): NoteTab {
    return noteTabs.tabs().find((tab) => tab.note.noteId === noteId)!;
  }

  function show(noteId: string): void {
    noteTreeState.selectNote(createReference(noteId));
  }

  function openInOwnTab(...noteIds: string[]): void {
    for (const noteId of noteIds) {
      noteTabs.openInOwnTab(createReference(noteId));
    }
  }

  async function restore(tabs: NoteTab[], lastNoteId: string | null): Promise<void> {
    libraryFixture.fakeBridge.localState = {
      ...defaultLocalState,
      tabs,
      lastOpenedNote: lastNoteId === null ? null : createReference(lastNoteId),
    };
    await TestBed.inject(RememberedState).load();
    noteTabs.restore();
    TestBed.tick();
  }

  beforeEach(async () => {
    libraryFixture = new LibraryFixture();
    const { fakeBridge, libraryState } = libraryFixture;
    fakeBridge.library = {
      folderPath: 'C:\\Library',
      books: [
        {
          status: 'available',
          id: bookId,
          name: 'Work',
          notes: createNotes('a', 'b', 'c', '\td', 'e'),
        },
      ],
      noteContents: {
        [bookId]: Object.fromEntries(
          ['a', 'b', 'c', 'd', 'e'].map((noteId) => [noteId, available(`${noteId}\n`)]),
        ),
      },
    };
    libraryState.setLibrary(fakeBridge.library);
    noteTreeState = TestBed.inject(NoteTreeState);
    noteTabs = TestBed.inject(NoteTabs);
    await restore([], 'a');
  });

  it('starts from the state of version 1.0.0 with one temporary tab', () => {
    expect(describeTabs()).toBe('~a*');
    expect(noteTabs.isStripShown()).toBe(false);
  });

  it('shows notes of the tree in the temporary tab', () => {
    show('b');
    show('c');

    expect(describeTabs()).toBe('~c*');
    expect(noteTabs.isStripShown()).toBe(false);
  });

  it('never replaces a note that has its own tab', () => {
    openInOwnTab('b', 'c');
    expect(describeTabs()).toBe('~a b c*');
    expect(noteTabs.isStripShown()).toBe(true);

    show('d');
    expect(describeTabs()).toBe('~d* b c');

    // Moving through the tree passes notes that have tabs.
    show('c');
    show('b');
    show('e');
    expect(describeTabs()).toBe('~e* b c');
  });

  it('keeps the temporary tab in its place', () => {
    noteTabs.keep(createReference('a'));
    expect(describeTabs()).toBe('a*');
    expect(noteTabs.isStripShown()).toBe(true);

    show('b');
    expect(describeTabs()).toBe('a ~b*');
    openInOwnTab('b');
    expect(describeTabs()).toBe('a b*');
  });

  it('goes to the next tab after closing, otherwise to the previous one', () => {
    openInOwnTab('b', 'c', 'd');
    show('b');
    noteTabs.close(findTab('b'));
    expect(describeTabs()).toBe('~a c* d');

    noteTabs.close(findTab('a'));
    expect(describeTabs()).toBe('c* d');

    show('d');
    noteTabs.close(findTab('d'));
    expect(describeTabs()).toBe('c*');
  });

  it('leaves the note of the only tab open', () => {
    openInOwnTab('a');
    noteTabs.close(findTab('a'));

    expect(describeTabs()).toBe('~a*');
    expect(noteTabs.isStripShown()).toBe(false);
  });

  it('closes all other tabs', () => {
    openInOwnTab('b', 'c');
    noteTabs.closeOthers(findTab('b'));

    expect(describeTabs()).toBe('b*');
  });

  it('keeps the text and the undo history of a closed tab', () => {
    openInOwnTab('b');
    const note = libraryFixture.open('b');
    libraryFixture.type(note, 'New text');
    noteTabs.close(findTab('b'));

    expect(libraryFixture.openNotes.changedNotes()).toEqual([note]);
    openInOwnTab('b');
    expect(libraryFixture.open('b')).toBe(note);
    expect(note.canUndo()).toBe(true);
  });

  it('selects tabs by number and one after another', () => {
    openInOwnTab('b', 'c');
    expect(noteTabs.selectByIndex(1)).toBe(true);
    expect(describeTabs()).toBe('~a b* c');
    expect(noteTabs.selectByIndex(7)).toBe(false);
    expect(describeTabs()).toBe('~a b* c');

    noteTabs.selectByOffset(1);
    noteTabs.selectByOffset(1);
    expect(describeTabs()).toBe('~a* b c');
    noteTabs.selectByOffset(-1);
    expect(describeTabs()).toBe('~a b c*');
  });

  it('has no current tab while a book is selected, and returns to the last one', () => {
    openInOwnTab('b', 'c');
    noteTreeState.selectByOffset(-Infinity);
    expect(describeTabs()).toBe('~a b c');
    expect(noteTabs.lastCurrentTab()).toBe(findTab('c'));

    noteTabs.selectByOffset(-1);
    expect(describeTabs()).toBe('~a b* c');
  });

  it('changes the order', () => {
    openInOwnTab('b', 'c');
    noteTabs.move(findTab('c'), findTab('a'));
    expect(describeTabs()).toBe('c* ~a b');
    noteTabs.move(findTab('c'), null);
    expect(describeTabs()).toBe('~a b c*');

    noteTabs.moveByOffset(findTab('a'), 1);
    expect(describeTabs()).toBe('b ~a c*');
    noteTabs.moveByOffset(findTab('c'), 1);
    noteTabs.moveByOffset(findTab('b'), -1);
    noteTabs.moveByOffset(findTab('c'), -1);
    expect(describeTabs()).toBe('b c* ~a');
  });

  it('restores the tabs, but not the ones of notes that are gone', async () => {
    openInOwnTab('b', 'c');
    show('b');
    TestBed.tick();
    const { tabs } = libraryFixture.fakeBridge.localState;
    expect(tabs).toEqual([
      { note: createReference('a'), isTemporary: true },
      { note: createReference('b'), isTemporary: false },
      { note: createReference('c'), isTemporary: false },
    ]);

    await restore([{ note: createReference('gone'), isTemporary: false }, ...tabs], 'b');
    expect(describeTabs()).toBe('~a b* c');
    expect(libraryFixture.fakeBridge.localState.tabs).toEqual(tabs);
  });

  it('opens the first tab when the last note is gone', async () => {
    await restore([{ note: createReference('c'), isTemporary: false }], 'gone');

    expect(describeTabs()).toBe('c*');
  });

  it('closes the tabs of deleted notes', async () => {
    openInOwnTab('d', 'c');
    const isDeleted = noteTreeState.deleteSelection();
    TestBed.inject(Confirmation).answer(true);
    await isDeleted;

    // The next note of the tree is shown, like without tabs.
    expect(describeTabs()).toBe('~e*');
  });

  it('hides a tab while its note is not in the library', async () => {
    openInOwnTab('b', 'e');
    const { library } = libraryFixture.fakeBridge;
    libraryFixture.deleteOutside('b');
    await TestBed.inject(LibraryRefresher).refresh();
    expect(describeTabs()).toBe('~a e*');

    libraryFixture.fakeBridge.library = library;
    await TestBed.inject(LibraryRefresher).refresh();
    expect(describeTabs()).toBe('~a b e*');
  });

  it('keeps the tab of a deleted note that has text in memory only', async () => {
    openInOwnTab('b', 'e');
    libraryFixture.type(libraryFixture.open('b'), 'New text');
    libraryFixture.deleteOutside('b');
    await TestBed.inject(LibraryRefresher).refresh();

    expect(describeTabs()).toBe('~a b e*');
    expect(TestBed.inject(TabItems).items()[1]?.name).toBe('b');
  });

  describe('items', () => {
    function describeItems(): string[] {
      return TestBed.inject(TabItems)
        .items()
        .map((item) => item.label);
    }

    it('tell the state of the notes', async () => {
      openInOwnTab('b', 'c');
      libraryFixture.changeFile('c', { status: 'missing' });
      await TestBed.inject(LibraryRefresher).refresh();
      libraryFixture.type(libraryFixture.open('b'), 'New text');
      expect(describeItems()).toEqual(['a, temporary', 'b, unsaved', 'c, missing']);

      libraryFixture.makeWritesFail('The disk is full');
      await TestBed.inject(NoteWriter).writeAll();
      expect(describeItems()[1]).toBe('b, not written to disk');
    });

    it('have the new name after renaming, and the parents of repeated names', async () => {
      openInOwnTab('b', 'd');
      const reference = createReference('d');
      await libraryFixture.libraryState.renameNote(reference, 'b');
      const items = TestBed.inject(TabItems).items();

      expect(items.map(({ name, parentName }) => [name, parentName])).toEqual([
        ['a', null],
        ['b', 'Work'],
        ['b', 'c'],
      ]);
      expect(items[2]?.title).toBe('Work › c › b');
    });
  });
});
