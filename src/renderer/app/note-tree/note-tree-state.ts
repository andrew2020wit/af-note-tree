import { computed, inject, Injectable, signal } from '@angular/core';

import type { NotePosition, NoteTreeItem } from '../../../shared/library';
import { findNote, flattenNotes } from '../../../shared/note-tree';
import { OperationQueue } from '../../../shared/operation-queue';
import { getTreeItemKey, type NoteReference } from '../../../shared/settings';
import { Confirmation, type ConfirmationRequest } from '../confirmation/confirmation';
import { LibraryState } from '../library/library-state';
import { OpenNotes } from '../note-editor/open-notes';
import { Notices } from '../notices/notices';
import { UnsavedChanges } from '../saving/unsaved-changes';
import { RememberedState } from '../settings/remembered-state';
import {
  type DropPlace,
  findDropPosition,
  findMovePosition,
  findNoteAncestors,
  findPositionAfter,
  type MoveDirection,
} from './note-moves';
import { createTreeRows, type TreeRow } from './tree-rows';

const newBookName = 'New book';
const newNoteName = 'New note';

/** What the left panel shows, and actions on the selected book or note. */
@Injectable({ providedIn: 'root' })
export class NoteTreeState {
  private readonly libraryState = inject(LibraryState);
  private readonly rememberedState = inject(RememberedState);
  private readonly openNotes = inject(OpenNotes);
  private readonly unsavedChanges = inject(UnsavedChanges);
  private readonly confirmation = inject(Confirmation);
  private readonly notices = inject(Notices);
  /** Every action starts from the result of the previous one, however quickly they follow. */
  private readonly operationQueue = new OperationQueue();
  private readonly selectedKeySignal = signal<string | null>(null);
  private readonly renamedKeySignal = signal<string | null>(null);
  /** The note that was created last, until another renaming starts. */
  private newNoteKey: string | null = null;
  private isRenamePending = false;
  /** A name that could not be written. Valid while its row is still being renamed. */
  private failedRename: { key: string; name: string } | null = null;

  /** Stays the same object when other parts of the remembered state change. */
  private readonly expandedItemKeys = computed(
    () => this.rememberedState.localState().expandedItemKeys,
  );
  private readonly expandedKeys = computed(() => new Set(this.expandedItemKeys()));

  readonly rows = computed(() =>
    createTreeRows(
      this.libraryState.books(),
      this.libraryState.noteContents(),
      this.expandedKeys(),
      this.unsavedChanges.keys(),
    ),
  );

  readonly selectedRow = computed(
    () => this.rows().find((row) => row.key === this.selectedKeySignal()) ?? null,
  );

  readonly selectedNote = computed<NoteReference | null>(() => {
    const row = this.selectedRow();

    return row?.noteId ? { bookId: row.bookId, noteId: row.noteId } : null;
  });

  /** A book whose book.json cannot be read cannot be changed. */
  readonly canChangeSelection = computed(() => {
    const row = this.selectedRow();

    return row !== null && this.libraryState.findAvailableBook(row.bookId) !== null;
  });

  /** Key of the row whose name is being edited. */
  readonly renamedKey = this.renamedKeySignal.asReadonly();

  /** Selects the note that was open before the restart, otherwise the first book. */
  restore(): void {
    const existingKeys = this.collectKeys();
    const expandedItemKeys = [...this.expandedKeys()].filter((key) => existingKeys.has(key));
    const { lastOpenedNote, activeNodeIndexes } = this.rememberedState.localState();
    this.rememberedState.change({
      expandedItemKeys,
      activeNodeIndexes: Object.fromEntries(
        Object.entries(activeNodeIndexes).filter(([key]) => existingKeys.has(key)),
      ),
    });

    const lastOpenedKey =
      lastOpenedNote && getTreeItemKey(lastOpenedNote.bookId, lastOpenedNote.noteId);

    if (lastOpenedNote && lastOpenedKey && existingKeys.has(lastOpenedKey)) {
      this.selectItem(lastOpenedNote.bookId, lastOpenedNote.noteId);
    } else {
      this.selectedKeySignal.set(this.rows()[0]?.key ?? null);
    }
  }

  /** Keeps something sensible selected after the files were read again. */
  followLibrary(): void {
    const selectedKey = this.selectedKeySignal();

    if (selectedKey === null || this.selectedRow()) {
      return;
    }

    const [bookId = '', noteId = null] = selectedKey.split('/');
    const existingKeys = this.collectKeys();

    if (existingKeys.has(selectedKey)) {
      // Another program has moved the note, so it may be inside a collapsed one.
      this.selectItem(bookId, noteId);
    } else if (!noteId || !this.openNotes.find({ bookId, noteId })?.isChanged()) {
      const bookRow = this.rows().find((row) => row.key === getTreeItemKey(bookId, null));
      this.selectedKeySignal.set((bookRow ?? this.rows()[0])?.key ?? null);
    }
  }

  selectNote({ bookId, noteId }: NoteReference): void {
    this.selectItem(bookId, noteId);
  }

  /** Resolves when all actions that have already started are finished. */
  async waitForPendingActions(): Promise<void> {
    await this.operationQueue.run(() => Promise.resolve());
  }

  selectRow(row: TreeRow): void {
    this.selectItem(row.bookId, row.noteId);
  }

  /** Moves the selection by visible rows and stops at the first and the last one. */
  selectByOffset(offset: number): void {
    const rows = this.rows();
    const currentIndex = rows.findIndex((row) => row.key === this.selectedKeySignal());
    const index = currentIndex === -1 ? 0 : currentIndex + offset;
    const row = rows[Math.min(Math.max(index, 0), rows.length - 1)];

    if (row) {
      this.selectRow(row);
    }
  }

  setExpanded(row: TreeRow, isExpanded: boolean): void {
    if (isExpanded) {
      this.expandKeys([row.key]);
      return;
    }

    const { expandedItemKeys } = this.rememberedState.localState();
    const isSelectionInside = this.isInside(this.selectedRow(), row);
    this.rememberedState.change({
      expandedItemKeys: expandedItemKeys.filter((key) => key !== row.key),
    });

    // The selected row must stay visible.
    if (isSelectionInside) {
      this.selectRow(row);
    }
  }

  /** Right arrow: expands the row, and on an expanded one goes to its first child. */
  expandOrSelectChild(): void {
    const row = this.selectedRow();

    if (row?.isExpanded) {
      this.selectByOffset(1);
    } else if (row && row.childCount > 0) {
      this.setExpanded(row, true);
    }
  }

  /** Left arrow: collapses the row, and on a collapsed one goes to its parent. */
  collapseOrSelectParent(): void {
    const row = this.selectedRow();

    if (row?.isExpanded) {
      this.setExpanded(row, false);
      return;
    }

    const parentRow = this.rows().find((otherRow) => otherRow.key === row?.parentKey);

    if (parentRow) {
      this.selectRow(parentRow);
    }
  }

  createBook(): Promise<boolean> {
    return this.run('Could not create a book.', async () => {
      const book = await this.libraryState.createBook(newBookName);
      this.selectItem(book.id, null);
      this.renamedKeySignal.set(getTreeItemKey(book.id, null));
    });
  }

  /** Creates a note after the selected one, or nested into it. In a book, adds to its end. */
  createNote(isNested: boolean): Promise<boolean> {
    return this.run('Could not create a note.', async () => {
      const row = this.selectedRow();
      const position = row && this.findNewNotePosition(row, isNested);

      if (position) {
        const { bookId, noteId } = await this.libraryState.createNote(
          row.bookId,
          newNoteName,
          position,
        );
        this.selectItem(bookId, noteId);
        this.newNoteKey = getTreeItemKey(bookId, noteId);
        this.renamedKeySignal.set(this.newNoteKey);
      }
    });
  }

  startRename(): void {
    const row = this.selectedRow();

    if (row && this.canChangeSelection()) {
      this.newNoteKey = null;
      this.renamedKeySignal.set(row.key);
    }
  }

  /** Whether the name that is being edited is the first one of a new note. */
  isNamingNewNote(): boolean {
    return this.newNoteKey !== null && this.newNoteKey === this.renamedKeySignal();
  }

  cancelRename(): void {
    if (!this.isRenamePending) {
      this.renamedKeySignal.set(null);
    }
  }

  /** An empty name keeps the old one. After a failure the name can be edited further. */
  async finishRename(name: string): Promise<void> {
    const row = this.rows().find((otherRow) => otherRow.key === this.renamedKeySignal());

    if (!row || this.isRenamePending) {
      return;
    }

    const newName = name.trim();

    if (newName === '' || newName === row.name) {
      this.renamedKeySignal.set(null);
      return;
    }

    this.isRenamePending = true;

    const isRenamed = await this.run('Could not change the name.', async () => {
      const { bookId, noteId } = row;

      if (noteId === null) {
        await this.libraryState.renameBook(bookId, newName);
      } else {
        await this.libraryState.renameNote({ bookId, noteId }, newName);
      }
    });

    this.isRenamePending = false;

    this.failedRename = isRenamed ? null : { key: row.key, name: newName };

    if (isRenamed && this.renamedKeySignal() === row.key) {
      this.renamedKeySignal.set(null);
    }
  }

  /** The name that could not be written, while its row is still being renamed. */
  findUnwrittenName(): string | null {
    const { failedRename } = this;

    return failedRename && failedRename.key === this.renamedKeySignal() ? failedRename.name : null;
  }

  /** Deletes the selected book or note when the user confirms it. */
  async deleteSelection(): Promise<void> {
    const row = this.selectedRow();

    if (!row || !this.canChangeSelection()) {
      return;
    }

    if (!(await this.confirmation.ask(this.describeDeletion(row)))) {
      return;
    }

    await this.run('Could not delete.', async () => {
      const { bookId, noteId } = row;
      // The note may have been moved since the user asked to delete it.
      const currentRow = this.rows().find((otherRow) => otherRow.key === row.key) ?? row;
      const nextRow = this.findRowAfterDeletion(currentRow);
      const deletedNotes = this.findDeletedNotes(row);

      if (noteId === null) {
        await this.libraryState.deleteBook(bookId);
      } else {
        await this.libraryState.deleteNote({ bookId, noteId });
      }

      this.openNotes.forget(deletedNotes.map((note) => ({ bookId, noteId: note.id })));

      if (nextRow) {
        this.selectRow(nextRow);
      } else {
        this.selectedKeySignal.set(null);
      }
    });
  }

  canMoveSelection(direction: MoveDirection): boolean {
    return this.findSelectionMove(direction) !== null;
  }

  moveSelection(direction: MoveDirection): Promise<boolean> {
    return this.run('Could not move the note.', async () => {
      const move = this.findSelectionMove(direction);

      if (move) {
        await this.moveNote(move.note, move.position);
      }
    });
  }

  canDropNote(row: TreeRow, targetRow: TreeRow, place: DropPlace): boolean {
    return this.findDrop(row, targetRow, place) !== null;
  }

  dropNote(row: TreeRow, targetRow: TreeRow, place: DropPlace): Promise<boolean> {
    return this.run('Could not move the note.', async () => {
      const drop = this.findDrop(row, targetRow, place);

      if (drop) {
        await this.moveNote(drop.note, drop.position);
      }
    });
  }

  /** Runs after the previous actions. Resolves with false when the action has failed. */
  private async run(failureText: string, action: () => Promise<void>): Promise<boolean> {
    try {
      await this.operationQueue.run(action);

      return true;
    } catch (error) {
      this.notices.show(failureText, error);

      return false;
    }
  }

  private async moveNote(note: NoteReference, position: NotePosition): Promise<void> {
    await this.libraryState.moveNote(note, position);
    this.selectItem(note.bookId, note.noteId);
  }

  private findSelectionMove(
    direction: MoveDirection,
  ): { note: NoteReference; position: NotePosition } | null {
    const note = this.selectedNote();
    const book = note && this.libraryState.findAvailableBook(note.bookId);
    const position = book && findMovePosition(book.notes, note.noteId, direction);

    return position && { note, position };
  }

  /** Notes can be moved only within their book. */
  private findDrop(
    { bookId, noteId }: TreeRow,
    targetRow: TreeRow,
    place: DropPlace,
  ): { note: NoteReference; position: NotePosition } | null {
    const book = this.libraryState.findAvailableBook(bookId);

    if (!book || noteId === null || targetRow.bookId !== bookId) {
      return null;
    }

    const position = findDropPosition(book.notes, noteId, targetRow.noteId, place);

    return position && { note: { bookId, noteId }, position };
  }

  private findNewNotePosition(row: TreeRow, isNested: boolean): NotePosition | null {
    const book = this.libraryState.findAvailableBook(row.bookId);

    if (!book) {
      return null;
    }

    if (row.noteId === null) {
      return { parentId: null, index: book.notes.length };
    }

    return isNested
      ? { parentId: row.noteId, index: row.childCount }
      : findPositionAfter(book.notes, row.noteId);
  }

  /** The next sibling, otherwise the previous one, otherwise the parent. */
  private findRowAfterDeletion(row: TreeRow): TreeRow | null {
    const rows = this.rows();
    const siblings = rows.filter((otherRow) => otherRow.parentKey === row.parentKey);

    return (
      siblings.find((sibling) => sibling.position === row.position + 1) ??
      siblings.find((sibling) => sibling.position === row.position - 1) ??
      rows.find((otherRow) => otherRow.key === row.parentKey) ??
      null
    );
  }

  /** The note with the notes inside it, or all notes of the book. */
  private findDeletedNotes({ bookId, noteId }: TreeRow): NoteTreeItem[] {
    const notes = this.libraryState.findAvailableBook(bookId)?.notes ?? [];

    return flattenNotes(noteId === null ? notes : [findNote(notes, noteId)]);
  }

  private describeDeletion(row: TreeRow): ConfirmationRequest {
    const { noteId, name } = row;
    const noteCount = this.findDeletedNotes(row).length - (noteId === null ? 0 : 1);
    const countText = noteCount === 1 ? '1 note' : `${noteCount} notes`;
    const warning = 'This cannot be undone.';

    if (noteId === null) {
      return {
        title: `Delete the book “${name}”?`,
        text: noteCount === 0 ? warning : `The book has ${countText}. ${warning}`,
        confirmLabel: 'Delete the book',
        isDestructive: true,
      };
    }

    return {
      title: `Delete the note “${name}”?`,
      text: noteCount === 0 ? warning : `${countText} inside it will be deleted too. ${warning}`,
      confirmLabel: noteCount === 0 ? 'Delete the note' : `Delete ${noteCount + 1} notes`,
      isDestructive: true,
    };
  }

  /** Selects the item, makes it visible, and remembers it if it is a note. */
  private selectItem(bookId: string, noteId: string | null): void {
    this.selectedKeySignal.set(getTreeItemKey(bookId, noteId));

    if (noteId === null) {
      return;
    }

    const notes = this.libraryState.findAvailableBook(bookId)?.notes ?? [];
    this.expandKeys([
      getTreeItemKey(bookId, null),
      ...findNoteAncestors(notes, noteId).map((note) => getTreeItemKey(bookId, note.id)),
    ]);

    const { lastOpenedNote } = this.rememberedState.localState();

    if (lastOpenedNote?.bookId !== bookId || lastOpenedNote.noteId !== noteId) {
      this.rememberedState.change({ lastOpenedNote: { bookId, noteId } });
    }
  }

  private expandKeys(keys: readonly string[]): void {
    const expandedKeys = this.expandedKeys();
    const newKeys = keys.filter((key) => !expandedKeys.has(key));

    if (newKeys.length > 0) {
      this.rememberedState.change({ expandedItemKeys: [...expandedKeys, ...newKeys] });
    }
  }

  private isInside(row: TreeRow | null, ancestorRow: TreeRow): boolean {
    if (!row || row.key === ancestorRow.key || row.bookId !== ancestorRow.bookId) {
      return false;
    }

    if (ancestorRow.noteId === null) {
      return true;
    }

    const notes = this.libraryState.findAvailableBook(row.bookId)?.notes ?? [];

    return (
      row.noteId !== null &&
      findNoteAncestors(notes, row.noteId).some((note) => note.id === ancestorRow.noteId)
    );
  }

  private collectKeys(): Set<string> {
    return new Set(
      this.libraryState
        .availableBooks()
        .flatMap((book) => [
          getTreeItemKey(book.id, null),
          ...flattenNotes(book.notes).map((note) => getTreeItemKey(book.id, note.id)),
        ]),
    );
  }
}
