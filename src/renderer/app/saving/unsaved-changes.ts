import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';

import type { UnsavedChangesResult } from '../../../shared/library';
import { getTreeItemKey } from '../../../shared/settings';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { LibraryState } from '../library/library-state';
import type { OpenNote } from '../note-editor/open-note';
import { OpenNotes } from '../note-editor/open-notes';

/**
 * What a full save would commit: files that differ from the last commit, and text that is not
 * on disk yet.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly libraryState = inject(LibraryState);
  private readonly openNotes = inject(OpenNotes);
  /** Keys of books and notes whose files differ from the last commit. */
  private readonly uncommittedKeys = signal<ReadonlySet<string>>(new Set());
  /** Also counts files that are not in the tree, for example of deleted notes. */
  private readonly hasUncommittedFiles = signal(false);
  private currentRefresh: Promise<void> | null = null;
  private isRefreshOutdated = false;

  /** Keys of unsaved books and notes, see `getTreeItemKey`. */
  readonly keys = computed<ReadonlySet<string>>(
    () =>
      new Set([
        ...this.uncommittedKeys(),
        ...this.openNotes.changedNotes().map((note) => note.key),
      ]),
    { equal: hasSameItems },
  );

  readonly hasChanges = computed(() => this.hasUncommittedFiles() || this.keys().size > 0);

  constructor() {
    effect(() => {
      // The files may have changed whenever the state of the library changes.
      this.libraryState.books();
      this.libraryState.noteContents();

      if (this.libraryState.folderPath() !== null) {
        untracked(() => void this.refresh());
      }
    });
  }

  /** Another library is being opened. A comparison that is still running belongs to the old one. */
  clear(): void {
    this.isRefreshOutdated = true;
    this.uncommittedKeys.set(new Set());
    this.hasUncommittedFiles.set(false);
  }

  /** Must be called together with the change of `OpenNote.diskText`: the mark must not blink. */
  addWrittenNote(note: OpenNote): void {
    this.isRefreshOutdated = true;
    this.hasUncommittedFiles.set(true);
    this.uncommittedKeys.update((keys) => new Set(keys).add(note.key));
  }

  /** Compares the files with the last commit. */
  refresh(): Promise<void> {
    this.isRefreshOutdated = true;
    this.currentRefresh ??= this.compareUntilCurrent().finally(() => (this.currentRefresh = null));

    return this.currentRefresh;
  }

  private async compareUntilCurrent(): Promise<void> {
    try {
      while (this.isRefreshOutdated) {
        this.isRefreshOutdated = false;
        const result = await this.applicationBridge.findUnsavedChanges();

        // A note written in the meantime would lose its mark.
        if (!this.isRefreshOutdated) {
          this.apply(result);
        }
      }
    } catch (error) {
      console.error(error);
    }
  }

  /** Without git the marks stay as they were. The full save tells the user about the problem. */
  private apply(result: UnsavedChangesResult): void {
    if (result.status === 'failed') {
      return;
    }

    const noteKeys = Object.entries(result.noteIds).flatMap(([bookId, noteIds]) =>
      noteIds.map((noteId) => getTreeItemKey(bookId, noteId)),
    );
    this.uncommittedKeys.set(new Set([...result.bookIds, ...noteKeys]));
    this.hasUncommittedFiles.set(result.hasChanges);
  }
}

function hasSameItems(first: ReadonlySet<string>, second: ReadonlySet<string>): boolean {
  return first.size === second.size && [...first].every((item) => second.has(item));
}
