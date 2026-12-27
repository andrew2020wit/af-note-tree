import type { ChoosePictureResult } from './background-picture';
import type {
  AvailableBook,
  CreateNoteResult,
  DeletedNoteNames,
  Library,
  NotePosition,
  OpenLibraryResult,
  SaveLibraryResult,
  UnsavedChangesResult,
  WriteNoteResult,
} from './library';
import type { LoadedSettings, LocalState, LocalStateChanges, Settings } from './settings';

/** Name of the `window` property that holds the bridge in the renderer. */
export const applicationBridgeKey = 'applicationBridge';

/**
 * Methods of the main process. Expected problems are returned as results. Unexpected ones,
 * such as a failed write, reject the promise.
 */
export interface MainProcessMethods {
  getSettings(): Promise<LoadedSettings>;
  /** Invalid values are replaced with defaults. Returns all settings after the change. */
  changeSettings(changes: Partial<Settings>): Promise<Settings>;
  /**
   * Shows a system dialog and copies the chosen picture for the background of notes. The copy is
   * used after the settings refer to it. Copies that no setting refers to are removed later.
   */
  chooseBackgroundPicture(): Promise<ChoosePictureResult>;
  getLocalState(): Promise<LocalState>;
  changeLocalState(changes: LocalStateChanges): Promise<void>;

  /** Shows a system dialog. Returns null when the user cancels it. */
  chooseLibraryFolder(): Promise<string | null>;
  openLibrary(folderPath: string, isForeignFolderConfirmed: boolean): Promise<OpenLibraryResult>;
  /** Reads all files again to find changes made outside the application. */
  readLibrary(): Promise<Library>;
  /** Full save: commits everything that is already written to disk. */
  saveLibrary(): Promise<SaveLibraryResult>;
  findUnsavedChanges(): Promise<UnsavedChangesResult>;

  createBook(name: string): Promise<AvailableBook>;
  renameBook(bookId: string, name: string): Promise<AvailableBook>;
  deleteBook(bookId: string): Promise<void>;

  createNote(bookId: string, name: string, position: NotePosition): Promise<CreateNoteResult>;
  renameNote(bookId: string, noteId: string, name: string): Promise<AvailableBook>;
  /** The index in the position is counted without the moved note. */
  moveNote(bookId: string, noteId: string, position: NotePosition): Promise<AvailableBook>;
  /** Deletes the note with its nested notes. */
  deleteNote(bookId: string, noteId: string): Promise<AvailableBook>;
  /**
   * Writes the note only if its file still has the expected text: the one last read or
   * written. Pass null when the file is known to be missing.
   */
  writeNote(
    bookId: string,
    noteId: string,
    text: string,
    expectedText: string | null,
  ): Promise<WriteNoteResult>;
  /**
   * Writes a note that was deleted outside the application and lists it in its book again.
   * Reports a conflict when its file exists.
   */
  restoreNote(
    bookId: string,
    noteId: string,
    text: string,
    names: DeletedNoteNames,
  ): Promise<WriteNoteResult>;

  /** Starts calls of `onKeyboardLanguageChanged`. The first one is with the current language. */
  watchKeyboardLanguage(): Promise<void>;

  /** Tells whether closing the window at this moment would lose text. */
  setHasUnwrittenText(hasUnwrittenText: boolean): Promise<void>;
  /** Must follow every close request at once. Otherwise the page is considered hung. */
  acknowledgeCloseRequest(): Promise<void>;
  /** Closes the window without any more questions. */
  closeWindow(): Promise<void>;
}

/** API that the preload script exposes to the renderer. */
export interface ApplicationBridge extends MainProcessMethods {
  /** The user or the system wants to close the window. It stays open until `closeWindow`. */
  onCloseRequested(listener: () => void): void;
  /**
   * The language of the keyboard layout as an ISO 639 code. `null` when it cannot be found out, or
   * when there is no other one to choose. See `watchKeyboardLanguage`.
   */
  onKeyboardLanguageChanged(listener: (language: string | null) => void): void;
}

export const closeRequestedChannel = 'window:close-requested';
export const keyboardLanguageChannel = 'keyboard:language';

export const ipcChannels: Record<keyof MainProcessMethods, string> = {
  getSettings: 'settings:get',
  changeSettings: 'settings:change',
  chooseBackgroundPicture: 'settings:choose-background-picture',
  getLocalState: 'local-state:get',
  changeLocalState: 'local-state:change',
  chooseLibraryFolder: 'library:choose-folder',
  openLibrary: 'library:open',
  readLibrary: 'library:read',
  saveLibrary: 'library:save',
  findUnsavedChanges: 'library:find-unsaved-changes',
  createBook: 'book:create',
  renameBook: 'book:rename',
  deleteBook: 'book:delete',
  createNote: 'note:create',
  renameNote: 'note:rename',
  moveNote: 'note:move',
  deleteNote: 'note:delete',
  writeNote: 'note:write',
  restoreNote: 'note:restore',
  watchKeyboardLanguage: 'keyboard:watch-language',
  setHasUnwrittenText: 'window:set-has-unwritten-text',
  acknowledgeCloseRequest: 'window:acknowledge-close-request',
  closeWindow: 'window:close',
};
