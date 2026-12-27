import { computed, inject, Injectable } from '@angular/core';

import type { NoteReference, NoteTab } from '../../../shared/settings';
import { LibraryState } from '../library/library-state';
import { findNoteAncestors, findNoteLocation } from '../note-tree/note-moves';
import { NoteWriter } from '../saving/note-writer';
import { UnsavedChanges } from '../saving/unsaved-changes';
import { getTabKey, NoteTabs } from './note-tabs';

export type TabMark = 'unsaved' | 'failed';

/** What the strip shows for a tab. */
export interface TabItem {
  key: string;
  tab: NoteTab;
  name: string;
  /** Tells apart notes with the same name. */
  parentName: string | null;
  isCurrent: boolean;
  problem: 'missing' | 'unreadable' | null;
  mark: TabMark | null;
  /** Shown under the pointer. */
  title: string;
  /** For screen readers. */
  label: string;
}

const pathSeparator = ' › ';

const markLabels: Record<TabMark, string> = {
  unsaved: 'unsaved',
  failed: 'not written to disk',
};

/** Names and marks of the tabs. */
@Injectable({ providedIn: 'root' })
export class TabItems {
  private readonly libraryState = inject(LibraryState);
  private readonly noteTabs = inject(NoteTabs);
  private readonly unsavedChanges = inject(UnsavedChanges);
  private readonly noteWriter = inject(NoteWriter);

  readonly items = computed(() => {
    const currentTab = this.noteTabs.currentTab();
    const failedKeys = new Set(this.noteWriter.failedNotes().map((note) => note.key));
    const paths = this.paths();
    const names = paths.map((path) => path.at(-1));

    return this.noteTabs.tabs().map((tab, i): TabItem => {
      const key = getTabKey(tab);
      const path = paths[i] ?? [];
      const name = path.at(-1) ?? '';
      const isNameRepeated = names.filter((otherName) => otherName === name).length > 1;
      const problem = this.findProblem(tab.note);
      let mark: TabMark | null = null;

      if (failedKeys.has(key)) {
        mark = 'failed';
      } else if (this.unsavedChanges.keys().has(key)) {
        mark = 'unsaved';
      }

      const pathText = path.join(pathSeparator);

      return {
        key,
        tab,
        name,
        parentName: (isNameRepeated && path.at(-2)) || null,
        isCurrent: tab === currentTab,
        problem,
        mark,
        title: tab.isTemporary
          ? `${pathText}\nThe next note opens in this tab. Double-click to keep it.`
          : pathText,
        label: [name, tab.isTemporary && 'temporary', problem, mark && markLabels[mark]]
          .filter(Boolean)
          .join(', '),
      };
    });
  });

  /** The names of the book, of the notes above, and of the note itself. */
  private readonly paths = computed(() =>
    this.noteTabs.tabs().map(({ note }) => this.findPath(note)),
  );

  private findPath(reference: NoteReference): string[] {
    const { bookId, noteId } = reference;
    const book = this.libraryState.findAvailableBook(bookId);
    const location = book && findNoteLocation(book.notes, noteId);

    if (!location) {
      const { bookName, noteName } = this.libraryState.findNoteNames(reference);

      return [bookName, noteName];
    }

    return [
      book.name,
      ...findNoteAncestors(book.notes, noteId).map((note) => note.name),
      location.siblings[location.index]?.name ?? '',
    ];
  }

  private findProblem(reference: NoteReference): TabItem['problem'] {
    const status = this.libraryState.getNoteContent(reference)?.status;

    return status === 'missing' || status === 'unreadable' ? status : null;
  }
}
