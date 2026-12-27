import { computed, effect, inject, Injectable, linkedSignal, untracked } from '@angular/core';

import { flattenNotes } from '../../../shared/note-tree';
import { getTreeItemKey, type NoteReference, type NoteTab } from '../../../shared/settings';
import { LibraryState } from '../library/library-state';
import { OpenNotes } from '../note-editor/open-notes';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { RememberedState } from '../settings/remembered-state';

/**
 * Notes that the user keeps at hand. The current tab is always the note selected in the tree.
 * A note without a tab takes the temporary one, so browsing the tree never replaces the notes
 * that got tabs of their own.
 *
 * Text does not depend on tabs: it stays in `OpenNotes` when a tab is closed.
 */
@Injectable({ providedIn: 'root' })
export class NoteTabs {
  private readonly rememberedState = inject(RememberedState);
  private readonly libraryState = inject(LibraryState);
  private readonly openNotes = inject(OpenNotes);
  private readonly noteTreeState = inject(NoteTreeState);

  /** Also has notes that do not exist now. They may come back, for example with a git checkout. */
  private readonly allTabs = linkedSignal<NoteReference | null, readonly NoteTab[]>({
    source: this.noteTreeState.selectedNote,
    computation: (selectedNote, previous) => {
      const tabs = previous?.value ?? [];

      return selectedNote ? addNote(tabs, selectedNote) : tabs;
    },
  });

  private readonly existingKeys = computed(
    () =>
      new Set(
        this.libraryState
          .availableBooks()
          .flatMap((book) =>
            flattenNotes(book.notes).map((note) => getTreeItemKey(book.id, note.id)),
          ),
      ),
  );

  readonly tabs = computed(() => this.allTabs().filter((tab) => this.isAvailable(tab)));

  /** A single temporary tab shows nothing that the tree does not show. */
  readonly isStripShown = computed(() => this.tabs().some((tab) => !tab.isTemporary));

  /** `null` when a book is selected. */
  readonly currentTab = computed(() => {
    const selectedNote = this.noteTreeState.selectedNote();

    return (selectedNote && this.findTab(selectedNote)) ?? null;
  });

  /** The current tab, or the one that was current before a book was selected. */
  readonly lastCurrentTab = computed(() => {
    const { lastOpenedNote } = this.rememberedState.localState();

    return (
      this.currentTab() ??
      (lastOpenedNote && this.findTab(lastOpenedNote)) ??
      this.tabs()[0] ??
      null
    );
  });

  constructor() {
    effect(() => {
      const tabs = this.allTabs();
      untracked(() => {
        if (tabs !== this.rememberedState.localState().tabs) {
          this.rememberedState.change({ tabs: [...tabs] });
        }
      });
    });
  }

  /** Opens the tabs from the last time, and the last note. Must be called for every library. */
  restore(): void {
    const { tabs } = this.rememberedState.localState();
    this.allTabs.set(tabs.filter((tab) => this.existingKeys().has(getTabKey(tab))));
    this.noteTreeState.restore();
    const [firstTab] = this.tabs();

    if (firstTab && !this.noteTreeState.selectedNote()) {
      this.select(firstTab);
    }
  }

  select({ note }: NoteTab): void {
    this.noteTreeState.selectNote(note);
  }

  /** Counted from zero. */
  selectByIndex(index: number): boolean {
    const tab = this.tabs()[index];

    if (tab) {
      this.select(tab);
    }

    return tab !== undefined;
  }

  /** After the last tab goes to the first one. */
  selectByOffset(offset: number): void {
    const tabs = this.tabs();
    const lastCurrentTab = this.lastCurrentTab();

    if (lastCurrentTab) {
      const index = tabs.indexOf(lastCurrentTab) + offset;
      this.selectByIndex((index + tabs.length) % tabs.length);
    }
  }

  /** Shows the note in a tab that other notes do not replace. */
  openInOwnTab(note: NoteReference): void {
    this.keep(note);
    this.noteTreeState.selectNote(note);
  }

  /** Makes the tab of the note permanent, or adds a permanent one. */
  keep(note: NoteReference): void {
    const newTab: NoteTab = { note, isTemporary: false };
    this.allTabs.update((tabs) =>
      tabs.some((tab) => isTabOf(tab, note))
        ? tabs.map((tab) => (isTabOf(tab, note) && tab.isTemporary ? newTab : tab))
        : [...tabs, newTab],
    );
  }

  /**
   * The next tab becomes current, otherwise the previous one. The only tab becomes temporary
   * instead: its note stays open, and the strip goes away.
   */
  close(closedTab: NoteTab): void {
    const tabs = this.tabs();
    const index = tabs.indexOf(closedTab);

    if (index === -1) {
      return;
    }

    if (tabs.length === 1) {
      this.allTabs.set([{ ...closedTab, isTemporary: true }]);
      return;
    }

    const nextTab = tabs[index + 1] ?? tabs[index - 1];

    if (closedTab === this.currentTab() && nextTab) {
      this.select(nextTab);
    }

    this.allTabs.update((allTabs) => allTabs.filter((tab) => !isTabOf(tab, closedTab.note)));
  }

  closeOthers(remainingTab: NoteTab): void {
    this.select(remainingTab);
    this.allTabs.set([remainingTab]);
  }

  /** Puts the tab before the other one, or at the end. */
  move(movedTab: NoteTab, nextTab: NoteTab | null): void {
    if (movedTab === nextTab) {
      return;
    }

    this.allTabs.update((tabs) => {
      const otherTabs = tabs.filter((tab) => tab !== movedTab);
      const index = nextTab ? otherTabs.indexOf(nextTab) : otherTabs.length;

      return otherTabs.toSpliced(index, 0, movedTab);
    });
  }

  moveByOffset(movedTab: NoteTab, offset: 1 | -1): void {
    const tabs = this.tabs();
    const index = tabs.indexOf(movedTab);

    if (offset === 1 && index < tabs.length - 1) {
      this.move(movedTab, tabs[index + 2] ?? null);
    } else if (offset === -1 && index > 0) {
      this.move(movedTab, tabs[index - 1] ?? null);
    }
  }

  private findTab(note: NoteReference): NoteTab | null {
    return this.tabs().find((tab) => isTabOf(tab, note)) ?? null;
  }

  /** Text that is not on disk keeps its tab until the user decides what to do with it. */
  private isAvailable(tab: NoteTab): boolean {
    return (
      this.existingKeys().has(getTabKey(tab)) ||
      (this.openNotes.find(tab.note)?.isChanged() ?? false)
    );
  }
}

export function getTabKey({ note }: NoteTab): string {
  return getTreeItemKey(note.bookId, note.noteId);
}

function isTabOf({ note }: NoteTab, { bookId, noteId }: NoteReference): boolean {
  return note.bookId === bookId && note.noteId === noteId;
}

/** A note without a tab replaces the temporary one, or gets a new temporary tab at the end. */
function addNote(tabs: readonly NoteTab[], note: NoteReference): readonly NoteTab[] {
  if (tabs.some((tab) => isTabOf(tab, note))) {
    return tabs;
  }

  const newTab: NoteTab = { note, isTemporary: true };

  return tabs.some((tab) => tab.isTemporary)
    ? tabs.map((tab) => (tab.isTemporary ? newTab : tab))
    : [...tabs, newTab];
}
