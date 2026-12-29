import * as path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { app, BrowserWindow, dialog, nativeTheme, screen } from 'electron';

import { closeRequestedChannel, keyboardLanguageChannel } from '../shared/application-bridge';
import { windowBackgrounds } from '../shared/note-colors';
import type { KeyboardLanguage } from './keyboard-language/keyboard-language';
import { WindowsKeyboardLanguage } from './keyboard-language/windows-keyboard-language';
import type { MainServices } from './main-application-bridge';
import { isRendererUrl } from './renderer-location';
import type { WindowClosing } from './window-closing';
import { fitWindowState, minimumWindowHeight, minimumWindowWidth } from './window-placement';

export async function openMainWindow(
  rendererUrl: string,
  { localStateStore, windowClosing, keyboardLanguage }: MainServices,
): Promise<void> {
  const windowState = fitWindowState(
    localStateStore.content.window,
    screen.getAllDisplays().map((display) => display.workArea),
  );

  const browserWindow = new BrowserWindow({
    title: `AF Note Tree ${app.getVersion()}`,
    width: windowState.width,
    height: windowState.height,
    ...windowState.position,
    minWidth: minimumWindowWidth,
    minHeight: minimumWindowHeight,
    show: false,
    backgroundColor: getWindowBackground(),
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Otherwise Chromium may download dictionaries, although nothing is ever checked.
      spellcheck: false,
    },
  });

  const initialBounds = browserWindow.getNormalBounds();
  let isClosing = false;

  browserWindow.once('ready-to-show', () => {
    if (windowState.isMaximized) {
      browserWindow.maximize();
    }

    browserWindow.show();
  });

  // The page does not know the version, so its own title must not replace this one.
  browserWindow.on('page-title-updated', (event) => event.preventDefault());

  attachWindowClosing(browserWindow, windowClosing);
  attachKeyboardLanguage(browserWindow, keyboardLanguage);

  // Seen for a moment at the edges while the window is becoming larger.
  const updateBackground = (): void => browserWindow.setBackgroundColor(getWindowBackground());
  nativeTheme.on('updated', updateBackground);
  browserWindow.once('closed', () => nativeTheme.off('updated', updateBackground));

  browserWindow.on('close', (event) => {
    if (event.defaultPrevented) {
      return;
    }

    isClosing = true;
    const bounds = browserWindow.getNormalBounds();
    // With a fractional screen scale the size is rounded up. If the rounded size was saved,
    // the window would grow with every restart.
    const placement = isDeepStrictEqual(bounds, initialBounds)
      ? windowState
      : { width: bounds.width, height: bounds.height, position: { x: bounds.x, y: bounds.y } };

    // The process stays alive until the state is written, see `finishBeforeQuit`.
    localStateStore
      .change({ window: { ...placement, isMaximized: browserWindow.isMaximized() } })
      .catch(console.error);
  });

  browserWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  browserWindow.webContents.on('will-navigate', (event) => {
    if (!isRendererUrl(event.url, rendererUrl)) {
      event.preventDefault();
    }
  });

  try {
    await browserWindow.loadURL(rendererUrl);
  } catch (error) {
    // The user may close the window before the page is loaded.
    if (!isClosing) {
      throw error;
    }
  }
}

/** What the window shows until its page is drawn. It must not flash with another appearance. */
function getWindowBackground(): string {
  return windowBackgrounds[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'];
}

/** Must be called before the window becomes active, so that no switch of the layout is missed. */
function attachKeyboardLanguage(
  browserWindow: BrowserWindow,
  keyboardLanguage: KeyboardLanguage,
): void {
  const source = process.platform === 'win32' ? new WindowsKeyboardLanguage(browserWindow) : null;

  keyboardLanguage.attachWindow(source, (language) => {
    if (!browserWindow.isDestroyed()) {
      browserWindow.webContents.send(keyboardLanguageChannel, language);
    }
  });
}

/** The window stays open until its page has written all notes, see `WindowClosing`. */
function attachWindowClosing(browserWindow: BrowserWindow, windowClosing: WindowClosing): void {
  const { webContents } = browserWindow;

  windowClosing.attachWindow({
    requestClose: () => webContents.send(closeRequestedChannel),
    close: () => browserWindow.close(),
    destroy: () => browserWindow.destroy(),
    askAboutHungPage: async (abortSignal) => {
      const { response } = await dialog.showMessageBox(browserWindow, {
        type: 'warning',
        title: 'AF Note Tree',
        message: 'The window does not respond',
        detail: 'Changes made in the last seconds may be lost if you close it now.',
        buttons: ['Wait', 'Close without saving'],
        defaultId: 0,
        cancelId: 0,
        signal: abortSignal,
      });

      return response === 1 ? 'close' : 'wait';
    },
  });

  browserWindow.on('close', (event) => {
    if (!windowClosing.handleClose()) {
      event.preventDefault();
    }
  });

  // The page and its text are gone, so there is nothing to wait for.
  webContents.on('render-process-gone', () => windowClosing.detachPage());
  webContents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) {
      windowClosing.detachPage();
    }
  });

  // Windows ends the process right after this event, so unwritten text has to delay it. The
  // window closes as soon as the text is on disk, and Windows goes on.
  browserWindow.on('query-session-end', (event) => {
    if (windowClosing.hasUnwrittenText) {
      event.preventDefault();
      setImmediate(() => browserWindow.close());
    }
  });
}
