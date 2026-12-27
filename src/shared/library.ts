export type NoteContent =
  | { status: 'available'; text: string }
  /** The note is listed in the book, but its file does not exist. */
  | { status: 'missing' }
  /** The file is not valid UTF-8 text. */
  | { status: 'unreadable' };

export interface NoteTreeItem {
  id: string;
  name: string;
  children: NoteTreeItem[];
}

export interface AvailableBook {
  status: 'available';
  id: string;
  name: string;
  notes: NoteTreeItem[];
}

export type BookProblem = 'missingBookFile' | 'invalidBookFile' | 'newerFormatVersion';

export interface UnreadableBook {
  status: 'unreadable';
  id: string;
  problem: BookProblem;
}

export type Book = AvailableBook | UnreadableBook;

export interface Library {
  folderPath: string;
  /** Sorted by name. */
  books: Book[];
  /** Contents of notes by book id and note id. */
  noteContents: Record<string, Record<string, NoteContent>>;
}

export type OpenLibraryResult =
  | { status: 'opened'; library: Library }
  /** The folder has other files and no books. Full save would commit all of them. */
  | { status: 'confirmationRequired' }
  /** The folder does not exist, for example because its drive is not connected. */
  | { status: 'folderMissing' };

export interface NotePosition {
  /** `null` is the top level of the book. */
  parentId: string | null;
  /** Position among the children of the parent. */
  index: number;
}

export interface CreateNoteResult {
  noteId: string;
  book: AvailableBook;
}

export type WriteNoteResult =
  | { status: 'written' }
  /** The file on disk differs from the expected text. Nothing was written. */
  | { status: 'conflict'; content: NoteContent };

/** Last known names of a note that was deleted outside the application. */
export interface DeletedNoteNames {
  bookName: string;
  noteName: string;
}

export type GitProblem =
  'gitMissing' | 'identityMissing' | 'detachedHead' | 'unresolvedConflicts' | 'gitError';

export interface GitFailure {
  status: 'failed';
  problem: GitProblem;
  /** Message from git, in English. */
  details: string;
}

export type SaveLibraryResult =
  { status: 'committed' } | { status: 'nothingToCommit' } | GitFailure;

export type UnsavedChangesResult =
  | {
      status: 'available';
      hasChanges: boolean;
      /** Changed notes by book id. May include deleted notes. */
      noteIds: Record<string, string[]>;
      /** Books with changes in names, order or nesting. */
      bookIds: string[];
    }
  | GitFailure;
