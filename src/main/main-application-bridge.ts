import { BrowserWindow, dialog, nativeTheme, type OpenDialogOptions } from 'electron';

import type { MainProcessMethods } from '../shared/application-bridge';
import type { LocalState, Settings } from '../shared/settings';
import type { BackgroundPictures } from './backgrounds/background-pictures';
import type { KeyboardLanguage } from './keyboard-language/keyboard-language';
import type { LibraryService } from './library/library-service';
import type { JsonFileStore } from './settings/json-file-store';
import type { WindowClosing } from './window-closing';

export interface MainServices {
  settingsStore: JsonFileStore<Settings>;
  localStateStore: JsonFileStore<LocalState>;
  libraryService: LibraryService;
  backgroundPictures: BackgroundPictures;
  windowClosing: WindowClosing;
  keyboardLanguage: KeyboardLanguage;
}

export function createMainProcessMethods({
  settingsStore,
  localStateStore,
  libraryService,
  backgroundPictures,
  windowClosing,
  keyboardLanguage,
}: MainServices): MainProcessMethods {
  return {
    getSettings: () =>
      Promise.resolve({
        settings: settingsStore.content,
        damagedFilePath: settingsStore.damagedFilePath,
      }),
    changeSettings: async (changes) => {
      // The content in memory changes at once, even if the file cannot be written.
      const writtenSettings = settingsStore.change(changes);
      nativeTheme.themeSource = settingsStore.content.appearance;
      const settings = await writtenSettings;

      if (changes.lightPicture !== undefined || changes.darkPicture !== undefined) {
        // What cannot be removed now is removed on the next start.
        backgroundPictures.removeUnused().catch(console.error);
      }

      return settings;
    },
    chooseBackgroundPicture: async () => {
      const sourcePath = await chooseWithDialog({
        title: 'Choose a background picture',
        filters: [
          { name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp'] },
          { name: 'All files', extensions: ['*'] },
        ],
        properties: ['openFile'],
      });

      return sourcePath === null ? { status: 'cancelled' } : backgroundPictures.copy(sourcePath);
    },
    getLocalState: () => Promise.resolve(localStateStore.content),
    changeLocalState: async (changes) => {
      await localStateStore.change(changes);
    },
    chooseLibraryFolder: () =>
      chooseWithDialog({
        title: 'Choose a library folder',
        ...(settingsStore.content.libraryPath !== null && {
          defaultPath: settingsStore.content.libraryPath,
        }),
        properties: ['openDirectory', 'createDirectory'],
      }),
    openLibrary: (folderPath, isForeignFolderConfirmed) =>
      libraryService.openLibrary(folderPath, isForeignFolderConfirmed),
    readLibrary: () => libraryService.readLibrary(),
    saveLibrary: () => libraryService.saveLibrary(),
    findUnsavedChanges: () => libraryService.findUnsavedChanges(),
    createBook: async (name) => libraryService.libraryStore.createBook(name),
    renameBook: async (bookId, name) => libraryService.libraryStore.renameBook(bookId, name),
    deleteBook: async (bookId) => libraryService.libraryStore.deleteBook(bookId),
    createNote: async (bookId, name, position) =>
      libraryService.libraryStore.createNote(bookId, name, position),
    renameNote: async (bookId, noteId, name) =>
      libraryService.libraryStore.renameNote(bookId, noteId, name),
    moveNote: async (bookId, noteId, position) =>
      libraryService.libraryStore.moveNote(bookId, noteId, position),
    deleteNote: async (bookId, noteId) => libraryService.libraryStore.deleteNote(bookId, noteId),
    writeNote: async (bookId, noteId, text, expectedText) =>
      libraryService.libraryStore.writeNote(bookId, noteId, text, expectedText),
    restoreNote: async (bookId, noteId, text, names) =>
      libraryService.libraryStore.restoreNote(bookId, noteId, text, names),
    watchKeyboardLanguage: () => keyboardLanguage.watch(),
    setHasUnwrittenText: (hasUnwrittenText) => {
      windowClosing.setHasUnwrittenText(hasUnwrittenText);

      return Promise.resolve();
    },
    acknowledgeCloseRequest: () => {
      windowClosing.acknowledge();

      return Promise.resolve();
    },
    closeWindow: () => {
      windowClosing.confirm();

      return Promise.resolve();
    },
  };
}

/** Returns null when the user cancels the dialog. */
async function chooseWithDialog(options: OpenDialogOptions): Promise<string | null> {
  const parentWindow = BrowserWindow.getAllWindows()[0];
  const { filePaths } = parentWindow
    ? await dialog.showOpenDialog(parentWindow, options)
    : await dialog.showOpenDialog(options);

  return filePaths[0] ?? null;
}
