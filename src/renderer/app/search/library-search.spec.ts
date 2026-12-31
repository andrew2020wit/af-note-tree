import { TestBed } from '@angular/core/testing';

import { describeState } from '../../../core/testing/editor-notation';
import { CurrentNote } from '../note-editor/current-note';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { available, createReference, LibraryFixture } from '../testing/library-fixture';
import { LibrarySearch } from './library-search';

describe('LibrarySearch', () => {
  let fixture: LibraryFixture;
  let librarySearch: LibrarySearch;

  function find(query: string): string[] {
    librarySearch.setQuery(query);

    return librarySearch
      .results()
      .map(({ note, segments }) => `${note.name}: ${segments.map(({ text }) => text).join('')}`);
  }

  beforeEach(() => {
    fixture = new LibraryFixture();
    librarySearch = TestBed.inject(LibrarySearch);
  });

  it('finds text that is not on disk yet', () => {
    const note = fixture.open('a');
    note.typeText('Unwritten', 9, 9);

    expect(find('unwritten')).toEqual(['a: Unwritten']);
    expect(find('b')).toEqual(['b: b', 'b: b']);
  });

  it('takes the text on disk when it is newer than the note in memory', () => {
    fixture.open('a');
    fixture.libraryState.setNoteContent(createReference('a'), available('From outside\r\n'));

    expect(find('outside')).toEqual(['a: From outside']);
  });

  it('finds words that are partly bold, and tags that are only text', () => {
    fixture.libraryState.setNoteContent(
      createReference('a'),
      available('Wo<b>rd</b> &lt;div> <i>removed</i>'),
    );
    expect(find('word <div> removed')).toEqual(['a: Word <div> removed']);
    expect(find('<b>')).toEqual([]);
    expect(find('&lt;')).toEqual([]);

    const note = fixture.open('a');
    note.typeText('Word!', 5, 5);
    expect(find('word!')).toEqual(['a: Word!']);
  });

  it('finds only the name of a note without a file', () => {
    fixture.open('a');
    fixture.libraryState.setNoteContent(createReference('a'), { status: 'missing' });

    expect(find('a')).toEqual(['a: a']);
  });

  it('opens the note with the found text selected', () => {
    fixture.libraryState.setNoteContent(
      createReference('b'),
      available('Parent\n\tSome text\n\t\tChild'),
    );
    find('TEXT');
    librarySearch.open();
    librarySearch.openResult(0);

    expect(librarySearch.isOpen()).toBe(false);
    TestBed.tick();
    const note = TestBed.inject(CurrentNote).note();
    expect(note?.reference).toEqual(createReference('b'));
    expect(note && describeState(note.state())).toEqual(['Parent', '\tSome |text|', '\t\tChild']);
  });

  it('opens the right node when leaving an empty one above it', () => {
    fixture.libraryState.setNoteContent(createReference('a'), available('First\nSecond\nThird'));
    const note = fixture.open('a');
    note.execute((state) => ({
      ...state,
      nodes: state.nodes.toSpliced(1, 0, { id: 10, depth: 0, text: '' }),
      activeNodeIndex: 1,
    }));
    find('third');
    librarySearch.openResult(0);

    expect(describeState(note.state())).toEqual(['First', 'Second', '|Third|']);
  });

  it('opens a note found by its name at its last active node', () => {
    fixture.libraryState.setNoteContent(createReference('a'), available('First\nSecond'));
    const note = fixture.open('a');
    note.execute((state) => ({ ...state, activeNodeIndex: 1 }));
    find('a');
    librarySearch.openResult(0);

    expect(TestBed.inject(NoteTreeState).selectedNote()).toEqual(createReference('a'));
    expect(note.state().activeNodeIndex).toBe(1);
  });

  it('moves through the results and adds more at the end', () => {
    fixture.libraryState.setNoteContent(
      createReference('a'),
      available(Array.from({ length: 150 }, (_, i) => `Line ${i}`).join('\n')),
    );
    find('line');
    expect(librarySearch.results()).toHaveLength(100);
    expect(librarySearch.hasMore()).toBe(true);

    librarySearch.moveSelection(-1);
    expect(librarySearch.selectedIndex()).toBe(0);

    librarySearch.moveSelection(99);
    librarySearch.moveSelection(1);
    expect(librarySearch.selectedIndex()).toBe(100);
    expect(librarySearch.results()).toHaveLength(150);

    librarySearch.moveSelection(1000);
    expect(librarySearch.selectedIndex()).toBe(149);

    find('lin');
    expect(librarySearch.selectedIndex()).toBe(0);
    expect(librarySearch.results()).toHaveLength(100);
  });

  it('has nothing selected without results', () => {
    find('nothing like this');
    librarySearch.moveSelection(1);

    expect(librarySearch.selectedIndex()).toBe(-1);
    librarySearch.open();
    librarySearch.openResult(-1);
    expect(librarySearch.isOpen()).toBe(true);
  });
});
