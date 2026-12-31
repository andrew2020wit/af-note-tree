import {
  computed,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';

import {
  type EditorState,
  findSelectedLinks,
  getSelectionText,
  linkSelection,
} from '../../../core';
import type { NoteTreeItem } from '../../../shared/library';
import { flattenNotes } from '../../../shared/note-tree';
import type { NoteReference } from '../../../shared/settings';
import { LibraryState } from '../library/library-state';
import { CurrentNote } from '../note-editor/current-note';
import type { OpenNote } from '../note-editor/open-note';
import { Notices } from '../notices/notices';
import { type SearchedNote, searchNotes, type SearchResult } from '../search/note-search';
import { NoteTabs } from '../tabs/note-tabs';

/** The text that is going to be a link. The choice is over as soon as anything in it changes. */
interface LinkRequest {
  note: OpenNote;
  state: EditorState;
  /** The selected text: often it is the name of the note. Empty for a link at the cursor. */
  text: string;
}

/**
 * Links between notes of one book: opens them, and lets the user choose a note for a new one. An id
 * from the text of a note is only looked up among the notes of its book, and never used in any other
 * way.
 */
@Injectable({ providedIn: 'root' })
export class NoteLinks {
  private readonly libraryState = inject(LibraryState);
  private readonly currentNote = inject(CurrentNote);
  private readonly noteTabs = inject(NoteTabs);
  private readonly notices = inject(Notices);
  private readonly request = signal<LinkRequest | null>(null);

  /** The user is choosing a note. */
  readonly isChoosing = computed(() => {
    const request = this.request();

    return (
      request !== null &&
      this.currentNote.note() === request.note &&
      request.note.state() === request.state
    );
  });

  private readonly querySignal = linkedSignal(() => this.request()?.text ?? '');
  readonly query = this.querySignal.asReadonly();

  /** Notes of the book in the order of the tree, without the one that gets the link. */
  private readonly notes = computed(() => {
    const reference = this.request()?.note.reference;
    const book = reference && this.libraryState.findAvailableBook(reference.bookId);

    return book
      ? collectNotes(book.id, book.name, book.notes, []).filter(
          (note) => note.reference.noteId !== reference.noteId,
        )
      : [];
  });

  /** Notes with the query in their names, or all of them. */
  readonly results = computed<readonly SearchResult[]>(() => {
    const query = this.querySignal();

    return query.trim() === ''
      ? this.notes().map((note) => ({
          kind: 'name',
          note,
          segments: [{ text: note.name, isMatch: false }],
        }))
      : searchNotes(this.notes(), query, Infinity).results;
  });

  /** At first it is the note that the link already leads to. */
  private readonly selectedIndexSignal = linkedSignal({
    source: () => ({ request: this.request(), query: this.querySignal() }),
    computation: ({ request, query }) => {
      const [link] = request ? findSelectedLinks(request.state) : [];
      const linkedIndex = untracked(this.results).findIndex(
        ({ note }) => note.reference.noteId === link?.noteId,
      );

      return query === request?.text ? Math.max(linkedIndex, 0) : 0;
    },
  });

  /** `-1` when there are no notes. */
  readonly selectedIndex = computed(() =>
    Math.min(this.selectedIndexSignal(), this.results().length - 1),
  );

  constructor() {
    effect(() => {
      // Undo could bring back the same state, but the question must not come back with it.
      if (this.request() && !this.isChoosing()) {
        this.request.set(null);
      }
    });
  }

  /** Asks the user where the selected text has to lead. */
  startChoosing(note: OpenNote): void {
    const state = note.state();
    this.request.set({ note, state, text: getSelectionText(state).trim() });
  }

  stopChoosing(): void {
    this.request.set(null);
  }

  setQuery(query: string): void {
    this.querySignal.set(query);
  }

  /** Stops at the first and the last note. */
  moveSelection(offset: number): void {
    const lastIndex = Math.max(this.results().length - 1, 0);
    this.selectedIndexSignal.set(Math.min(Math.max(this.selectedIndex() + offset, 0), lastIndex));
  }

  choose(index: number): void {
    const result = this.results()[index];
    const request = this.request();

    if (result && request && this.isChoosing()) {
      this.stopChoosing();
      request.note.execute((state) => linkSelection(state, result.note.reference.noteId));
    }
  }

  /** `null` when the book does not have such a note. */
  findName({ bookId, noteId }: NoteReference): string | null {
    const book = this.libraryState.findAvailableBook(bookId);

    return flattenNotes(book?.notes ?? []).find((note) => note.id === noteId)?.name ?? null;
  }

  /** Shows the note in its own tab. Returns `false` when there is no such note. */
  open(reference: NoteReference): boolean {
    if (this.findName(reference) === null) {
      this.notices.show('The note of this link is not in the book any more.');

      return false;
    }

    this.noteTabs.openInOwnTab(reference);

    return true;
  }
}

function collectNotes(
  bookId: string,
  bookName: string,
  notes: readonly NoteTreeItem[],
  parentNames: readonly string[],
): SearchedNote[] {
  return notes.flatMap(({ id: noteId, name, children }) => [
    // Only names are searched.
    { reference: { bookId, noteId }, bookName, parentNames, name, text: '', readNodes: () => [] },
    ...collectNotes(bookId, bookName, children, [...parentNames, name]),
  ]);
}
