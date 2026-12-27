import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';

import { LibraryState } from '../library/library-state';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { Notices } from '../notices/notices';
import { NoteWriter } from './note-writer';

/** Reads the files again when the user returns to the window: other programs change them too. */
@Injectable({ providedIn: 'root' })
export class LibraryRefresher {
  private readonly libraryState = inject(LibraryState);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly noteWriter = inject(NoteWriter);
  private readonly notices = inject(Notices);
  private currentRefresh: Promise<void> | null = null;
  private isRefreshOutdated = false;

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    const refresh = (): void => void this.refresh();
    window?.addEventListener('focus', refresh);
    inject(DestroyRef).onDestroy(() => window?.removeEventListener('focus', refresh));
  }

  /** Never rejects. If the files cannot be read, everything stays as it was. */
  async refresh(): Promise<void> {
    if (this.libraryState.folderPath() === null) {
      return;
    }

    this.isRefreshOutdated = true;
    this.currentRefresh ??= this.readUntilCurrent().finally(() => (this.currentRefresh = null));
    await this.currentRefresh;
  }

  /** A refresh that has already started may have missed the latest changes. */
  private async readUntilCurrent(): Promise<void> {
    while (this.isRefreshOutdated) {
      this.isRefreshOutdated = false;
      await this.readLibrary();
    }
  }

  private async readLibrary(): Promise<void> {
    try {
      await this.libraryState.refresh();
    } catch (error) {
      this.notices.report(
        'reading',
        'Could not read the library again. The window shows it as it was before.',
        error,
      );
      return;
    }

    this.notices.resolve('reading');
    this.noteTreeState.followLibrary();
    // Compares the changes in memory with the new texts.
    await this.noteWriter.writeAll();
  }
}
