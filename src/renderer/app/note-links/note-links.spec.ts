import { TestBed } from '@angular/core/testing';

import { selectText } from '../../../core';
import { describeState } from '../../../core/testing/editor-notation';
import { CurrentNote } from '../note-editor/current-note';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { Notices } from '../notices/notices';
import { NoteTabs } from '../tabs/note-tabs';
import { createNotes } from '../testing/fake-application-bridge';
import { available, bookId, createReference, LibraryFixture } from '../testing/library-fixture';
import { NoteLinks } from './note-links';

describe('NoteLinks', () => {
  let libraryFixture: LibraryFixture;
  let noteLinks: NoteLinks;

  function getNames(): string[] {
    return noteLinks.results().map(({ note }) => note.name);
  }

  beforeEach(() => {
    libraryFixture = new LibraryFixture();
    const { fakeBridge, libraryState } = libraryFixture;
    fakeBridge.library = {
      folderPath: 'C:\\Library',
      books: [
        {
          status: 'available',
          id: bookId,
          name: 'Work',
          notes: createNotes('a', 'b', '\tbc', 'd'),
        },
        { status: 'available', id: 'home', name: 'Home', notes: createNotes('other') },
      ],
      noteContents: {
        [bookId]: {
          a: available('One two\n'),
          b: available('b\n'),
          bc: available(''),
          d: available(''),
        },
        home: { other: available('Other\n') },
      },
    };
    libraryState.setLibrary(fakeBridge.library);
    TestBed.inject(NoteTreeState).selectNote(createReference('a'));
    noteLinks = TestBed.inject(NoteLinks);
    TestBed.tick();
  });

  it('makes a link to a chosen note of the same book', () => {
    const note = TestBed.inject(CurrentNote).note()!;
    note.execute((state) => selectText(state, 4, 7));
    noteLinks.startChoosing(note);
    expect(noteLinks.isChoosing()).toBe(true);
    expect(noteLinks.query()).toBe('two');
    expect(getNames()).toEqual([]);
    expect(noteLinks.selectedIndex()).toBe(-1);

    noteLinks.setQuery('');
    expect(getNames()).toEqual(['b', 'bc', 'd']);

    noteLinks.moveSelection(8);
    expect(noteLinks.selectedIndex()).toBe(2);
    noteLinks.setQuery('B');
    expect(getNames()).toEqual(['b', 'bc']);
    expect(noteLinks.selectedIndex()).toBe(0);
    noteLinks.moveSelection(1);
    noteLinks.choose(noteLinks.selectedIndex());

    expect(noteLinks.isChoosing()).toBe(false);
    expect(describeState(note.state())).toEqual(['One |<a href="bc">two</a>|']);

    // Without a selection the question starts from the note that the link leads to.
    note.execute((state) => selectText(state, 5, 5));
    noteLinks.startChoosing(note);
    expect(noteLinks.query()).toBe('');
    expect(noteLinks.selectedIndex()).toBe(1);
  });

  it('finds notes by the selected text at once', () => {
    const note = libraryFixture.open('a');
    note.typeText('See BC here', 11, 11);
    note.execute((state) => selectText(state, 3, 7));
    noteLinks.startChoosing(note);

    expect(noteLinks.query()).toBe('BC');
    expect(getNames()).toEqual(['bc']);
  });

  it('forgets the question when the text changes', () => {
    const note = TestBed.inject(CurrentNote).note()!;
    note.execute((state) => selectText(state, 4, 7));
    noteLinks.startChoosing(note);
    note.typeText('One', 3, 3);
    TestBed.tick();
    expect(noteLinks.isChoosing()).toBe(false);

    noteLinks.choose(0);
    note.undo();
    TestBed.tick();
    expect(noteLinks.isChoosing()).toBe(false);
    expect(note.text()).toBe('One two\n');
  });

  it('opens a note in its own tab and leaves the current one', () => {
    const noteTabs = TestBed.inject(NoteTabs);
    expect(noteLinks.open(createReference('b'))).toBe(true);
    TestBed.tick();

    expect(noteTabs.tabs().map(({ note, isTemporary }) => [note.noteId, isTemporary])).toEqual([
      ['a', true],
      ['b', false],
    ]);
    expect(noteTabs.currentTab()?.note.noteId).toBe('b');
  });

  it.each(['deleted', 'other', '__proto__', 'constructor', '../a'])(
    'does not open %j, which is not a note of the book',
    (noteId) => {
      expect(noteLinks.findName(createReference(noteId))).toBeNull();
      expect(noteLinks.open(createReference(noteId))).toBe(false);
      TestBed.tick();

      expect(TestBed.inject(NoteTreeState).selectedNote()).toEqual(createReference('a'));
      expect(TestBed.inject(Notices).notices()).toHaveLength(1);
    },
  );
});
