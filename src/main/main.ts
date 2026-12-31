import { mkdirSync } from 'node:fs';
import * as path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { app, BrowserWindow, dialog, Menu, nativeTheme } from 'electron';

import { BackgroundPictures } from './backgrounds/background-pictures';
import { registerIpcHandlers } from './ipc';
import { KeyboardLanguage } from './keyboard-language/keyboard-language';
import { removeTemporaryFiles } from './library/file-system';
import { LibraryService } from './library/library-service';
import { createMainProcessMethods, type MainServices } from './main-application-bridge';
import { openMainWindow } from './main-window';
import { packagedRendererUrl } from './renderer-location';
import { registerRendererScheme, serveRenderer } from './renderer-protocol';
import { JsonFileStore } from './settings/json-file-store';
import { parseLocalState, parseSettings } from './settings/settings-format';
import { prepareUserDataFolder } from './settings/user-data-folder';
import { WindowClosing } from './window-closing';

const developmentServerUrl = app.isPackaged
  ? undefined
  : process.env['AF_NOTE_TREE_DEVELOPMENT_SERVER_URL'];
const rendererUrl = developmentServerUrl ?? packagedRendererUrl;

/** A disk that does not answer must not keep the process alive forever. */
const lastWritesTimeoutMilliseconds = 10_000;

const customUserDataFolderPath = app.commandLine.getSwitchValue('user-data-dir');

if (customUserDataFolderPath) {
  // Tests must never touch the settings of the user.
  const userDataFolderPath = path.resolve(customUserDataFolderPath);
  mkdirSync(userDataFolderPath, { recursive: true });
  app.setPath('userData', userDataFolderPath);
} else {
  // Keep development away from the settings and the lock of the installed application.
  app.setPath('userData', prepareUserDataFolder(app.getPath('appData'), !app.isPackaged));
}

registerRendererScheme();

// Two instances must never write to the same library.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', focusMainWindow);
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(startApplication).catch(reportStartFailure);
} else {
  app.quit();
}

async function startApplication(): Promise<void> {
  if (app.isPackaged) {
    Menu.setApplicationMenu(process.platform === 'darwin' ? createMacMenu() : null);
  }

  const services = await createServices(app.getPath('userData'));
  // The title bar and the page follow it, so it has to be set before the window opens.
  nativeTheme.themeSource = services.settingsStore.content.appearance;
  finishBeforeQuit(services);
  serveRenderer(path.join(import.meta.dirname, '../renderer/browser'), services.backgroundPictures);
  registerIpcHandlers(createMainProcessMethods(services), rendererUrl);
  await openMainWindow(rendererUrl, services);
  // Left by an interrupted change. The user does not have to wait for it.
  services.backgroundPictures.removeUnused().catch(console.error);
}

/**
 * On macOS copying, pasting and quitting with the keyboard work only through a menu. The default menu
 * can also reload the page, and that would lose the text that is not written yet.
 */
function createMacMenu(): Menu {
  return Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ]);
}

async function createServices(userDataFolderPath: string): Promise<MainServices> {
  const settingsStore = new JsonFileStore(
    path.join(userDataFolderPath, 'settings.json'),
    parseSettings,
  );
  const localStateStore = new JsonFileStore(
    path.join(userDataFolderPath, 'state.json'),
    parseLocalState,
  );

  // A leftover temporary file does no harm, so it must not prevent startup.
  await removeTemporaryFiles(userDataFolderPath).catch(console.error);
  await Promise.all([settingsStore.load(), localStateStore.load()]);

  return {
    settingsStore,
    localStateStore,
    libraryService: new LibraryService(),
    backgroundPictures: new BackgroundPictures(
      path.join(userDataFolderPath, 'backgrounds'),
      settingsStore,
    ),
    windowClosing: new WindowClosing(),
    keyboardLanguage: new KeyboardLanguage(),
  };
}

/** Lets writes that have already started finish before the process ends. */
function finishBeforeQuit({ settingsStore, localStateStore, libraryService }: MainServices): void {
  let areWritesFinished = false;

  app.on('will-quit', (event) => {
    if (areWritesFinished) {
      return;
    }

    event.preventDefault();

    const lastWrites = Promise.allSettled([
      settingsStore.waitForPendingOperations(),
      localStateStore.waitForPendingOperations(),
      libraryService.waitForPendingOperations(),
    ]);

    void Promise.race([lastWrites, delay(lastWritesTimeoutMilliseconds)]).then(() => {
      areWritesFinished = true;
      app.quit();
    });
  });
}

function focusMainWindow(): void {
  const mainWindow = BrowserWindow.getAllWindows()[0];

  if (mainWindow?.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow?.focus();
}

function reportStartFailure(error: unknown): void {
  console.error(error);
  dialog.showErrorBox('AF Note Tree could not start', String(error));
  app.exit(1);
}
