import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';

import { activateNode, parseNodes, removeMarkup, selectText } from '../../../core';
import type { NoteTreeItem } from '../../../shared/library';
import type { NoteReference } from '../../../shared/settings';
import { LibraryState } from '../library/library-state';
import { OpenNotes } from '../note-editor/open-notes';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { NoteTabs } from '../tabs/note-tabs';
import { type SearchedNote, searchNotes, type SearchResult } from './note-search';

/** Results are added in such portions while the user moves through them. */
const resultPortion = 100;

/**
 * Search in names and texts of all notes, including text that is not on disk yet. Nothing is
 * computed while the search is closed, because the texts change all the time.
 */
@Injectable({ providedIn: 'root' })
export class LibrarySearch {
  private readonly libraryState = inject(LibraryState);
  private readonly openNotes = inject(OpenNotes);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly noteTabs = inject(NoteTabs);
  private readonly isOpenSignal = signal(false);
  private readonly querySignal = signal('');

  readonly isOpen = this.isOpenSignal.asReadonly();
  /** Stays after closing, so that the user can go on to the next result. */
  readonly query = this.querySignal.asReadonly();
  readonly isQueryEmpty = computed(() => this.querySignal().trim() === '');

  private readonly resultLimit = linkedSignal({
    source: this.querySignal,
    computation: () => resultPortion,
  });

  private readonly notes = computed(() =>
    this.libraryState
      .availableBooks()
      .flatMap((book) => this.collectNotes(book.id, book.name, book.notes, [])),
  );

  private readonly searchResults = computed(() =>
    searchNotes(this.notes(), this.querySignal(), this.resultLimit()),
  );

  readonly results = computed(() => this.searchResults().results);
  readonly hasMore = computed(() => this.searchResults().hasMore);

  private readonly selectedIndexSignal = linkedSignal({
    source: this.querySignal,
    computation: () => 0,
  });

  /** Of the result that Enter opens. `-1` when there are no results. */
  readonly selectedIndex = computed(() =>
    Math.min(this.selectedIndexSignal(), this.results().length - 1),
  );

  open(): void {
    this.isOpenSignal.set(true);
  }

  close(): void {
    this.isOpenSignal.set(false);
  }

  /** Another library is being opened. */
  clear(): void {
    this.close();
    this.setQuery('');
  }

  setQuery(query: string): void {
    this.querySignal.set(query);
  }

  /** Stops at the first and the last result. */
  moveSelection(offset: number): void {
    const index = Math.max(this.selectedIndex() + offset, 0);

    if (index >= this.results().length) {
      this.showMore();
    }

    this.selectedIndexSignal.set(Math.min(index, Math.max(this.results().length - 1, 0)));
  }

  showMore(): void {
    if (this.hasMore()) {
      this.resultLimit.update((limit) => limit + resultPortion);
    }
  }

  /** Opens the note. Text that was found in it becomes selected. */
  openResult(index: number, isInOwnTab = false): void {
    const result = this.results()[index];

    if (!result) {
      return;
    }

    this.selectedIndexSignal.set(index);
    this.close();
    this.showResult(result, isInOwnTab);
  }

  private showResult(result: SearchResult, isInOwnTab: boolean): void {
    const { reference } = result.note;

    if (isInOwnTab) {
      this.noteTabs.openInOwnTab(reference);
    } else {
      this.noteTreeState.selectNote(reference);
    }

    this.openNotes.open(reference);

    if (result.kind === 'node') {
      const { nodeIndex, matchRange } = result;
      this.openNotes
        .find(reference)
        ?.execute((state) =>
          selectText(activateNode(state, nodeIndex), matchRange.start, matchRange.end),
        );
    }
  }

  private collectNotes(
    bookId: string,
    bookName: string,
    notes: readonly NoteTreeItem[],
    parentNames: readonly string[],
  ): SearchedNote[] {
    return notes.flatMap(({ id: noteId, name, children }) => [
      {
        reference: { bookId, noteId },
        bookName,
        parentNames,
        name,
        ...this.getText({ bookId, noteId }),
      },
      ...this.collectNotes(bookId, bookName, children, [...parentNames, name]),
    ]);
  }

  private getText(reference: NoteReference): Pick<SearchedNote, 'text' | 'readNodes'> {
    const note = this.openNotes.findCurrent(reference);

    if (note) {
      return { text: removeMarkup(note.text()), readNodes: () => note.state().nodes };
    }

    const content = this.libraryState.getNoteContent(reference);
    const text = content?.status === 'available' ? content.text : '';

    return { text: removeMarkup(text), readNodes: () => parseNodes(text) };
  }
}
