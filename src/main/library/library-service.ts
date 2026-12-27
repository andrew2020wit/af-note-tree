import type {
  Library,
  OpenLibraryResult,
  SaveLibraryResult,
  UnsavedChangesResult,
} from '../../shared/library';
import { isFolder } from './file-system';
import { GitRepository } from './git-repository';
import { LibraryStore } from './library-store';

interface OpenedLibrary {
  libraryStore: LibraryStore;
  gitRepository: GitRepository;
}

/** The library the application works with. There is one at a time. */
export class LibraryService {
  private openedLibrary: OpenedLibrary | null = null;

  /** Files of the open library. */
  get libraryStore(): LibraryStore {
    return this.getOpenedLibrary().libraryStore;
  }

  /**
   * Opens a library or turns a folder into one. A folder with other files and no books is
   * opened only when the user has confirmed it.
   */
  async openLibrary(
    folderPath: string,
    isForeignFolderConfirmed: boolean,
  ): Promise<OpenLibraryResult> {
    if (!(await isFolder(folderPath))) {
      return { status: 'folderMissing' };
    }

    const libraryStore = new LibraryStore(folderPath);

    if (!isForeignFolderConfirmed && (await libraryStore.isForeignFolder())) {
      return { status: 'confirmationRequired' };
    }

    await libraryStore.removeTemporaryFiles();
    const library = await libraryStore.readLibrary();
    // Quitting waits only for the library that is open, so nothing may be left in this one.
    await this.waitForPendingOperations();
    this.openedLibrary = { libraryStore, gitRepository: new GitRepository(folderPath) };

    return { status: 'opened', library };
  }

  /** Reads all files again, for example after they were changed outside the application. */
  readLibrary(): Promise<Library> {
    return this.libraryStore.readLibrary();
  }

  /** Commits everything that is already written to disk. */
  async saveLibrary(): Promise<SaveLibraryResult> {
    const { libraryStore, gitRepository } = this.getOpenedLibrary();
    await libraryStore.waitForPendingOperations();

    return gitRepository.commitAll(formatDateAndTime(new Date()));
  }

  async findUnsavedChanges(): Promise<UnsavedChangesResult> {
    const { libraryStore, gitRepository } = this.getOpenedLibrary();
    await libraryStore.waitForPendingOperations();

    return gitRepository.findUnsavedChanges();
  }

  /** Resolves when all changes of files and commits that have already started are finished. */
  async waitForPendingOperations(): Promise<void> {
    await this.openedLibrary?.libraryStore.waitForPendingOperations();
    await this.openedLibrary?.gitRepository.waitForPendingOperations();
  }

  private getOpenedLibrary(): OpenedLibrary {
    if (!this.openedLibrary) {
      throw new Error('No library is open');
    }

    return this.openedLibrary;
  }
}

/** Local time, for example `2026-01-31 09:05:00`. */
export function formatDateAndTime(date: Date): string {
  const [year, month, day, hours, minutes, seconds] = [
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  ].map((value) => String(value).padStart(2, '0'));

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}
