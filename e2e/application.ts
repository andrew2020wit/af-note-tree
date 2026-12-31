import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  _electron as electron,
  type ElectronApplication,
  expect,
  type Locator,
  type Page,
  test as base,
} from '@playwright/test';

import type { LocalState, Settings } from '../src/shared/settings.ts';
import { bookId, writeLibrary } from './library-files.ts';

const executablePath = path.resolve('release', findExecutable());

/** Where electron-builder puts the program for this computer. */
function findExecutable(): string {
  switch (process.platform) {
    case 'win32':
      return 'win-unpacked/af-note-tree.exe';
    case 'darwin':
      return `${process.arch === 'arm64' ? 'mac-arm64' : 'mac'}/af-note-tree.app/Contents/MacOS/af-note-tree`;
    default:
      return 'linux-unpacked/af-note-tree';
  }
}

/** Folders of one test. The settings and the libraries of the user are never touched. */
export class TestFolders {
  readonly rootPath: string;
  readonly libraryPath: string;
  readonly userDataPath: string;
  /** The same for the application and for git started by a test. */
  readonly environment: Record<string, string>;

  constructor(rootPath: string) {
    this.rootPath = rootPath;
    this.libraryPath = path.join(rootPath, 'library');
    this.userDataPath = path.join(rootPath, 'user-data');
    this.environment = {
      ...(process.env as Record<string, string>),
      GIT_CONFIG_GLOBAL: path.join(rootPath, '.gitconfig'),
      GIT_CONFIG_NOSYSTEM: '1',
    };
  }

  static async create(): Promise<TestFolders> {
    const rootPath = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), 'af-note-tree-e2e-')),
    );
    const testFolders = new TestFolders(rootPath);
    await fs.mkdir(testFolders.libraryPath);
    await fs.mkdir(testFolders.userDataPath);
    await fs.writeFile(
      path.join(rootPath, '.gitconfig'),
      '[user]\n\tname = Test\n\temail = test@example.com\n',
    );

    return testFolders;
  }

  async writeSettings(settings: Partial<Settings>): Promise<void> {
    await this.writeUserData('settings.json', settings);
  }

  async writeLocalState(localState: Partial<LocalState>): Promise<void> {
    await this.writeUserData('state.json', localState);
  }

  async readSettings(): Promise<Settings> {
    return JSON.parse(
      await fs.readFile(path.join(this.userDataPath, 'settings.json'), 'utf8'),
    ) as Settings;
  }

  private async writeUserData(fileName: string, content: object): Promise<void> {
    await fs.writeFile(path.join(this.userDataPath, fileName), JSON.stringify(content));
  }
}

/** The packaged application in its own process, controlled like by a user. */
export class TestApplication {
  readonly electronApplication: ElectronApplication;
  readonly page: Page;
  /** Books and notes of the left panel. */
  readonly tree: Locator;
  /** Notes in the strip. There are none while a single note is open. */
  readonly tabs: Locator;
  /** Texts of the visible nodes. */
  readonly nodes: Locator;
  readonly activeNode: Locator;
  /** The field of a book or a note that is being renamed. */
  readonly nameInput: Locator;
  private isRunning = true;

  private constructor(electronApplication: ElectronApplication, page: Page) {
    this.electronApplication = electronApplication;
    this.page = page;
    electronApplication.on('close', () => (this.isRunning = false));
    this.tree = page.getByRole('tree', { name: 'Books and notes' });
    this.tabs = page.getByRole('tab');
    this.nodes = page.locator('.node:not([hidden]) .text');
    this.activeNode = page.getByRole('textbox', { name: 'Node' });
    this.nameInput = this.tree.getByRole('textbox', { name: 'Name' });
  }

  static async start(testFolders: TestFolders): Promise<TestApplication> {
    const electronApplication = await electron.launch({
      executablePath,
      args: [
        `--user-data-dir=${testFolders.userDataPath}`,
        // The windows of parallel tests cover each other.
        '--disable-backgrounding-occluded-windows',
        '--disable-features=CalculateNativeWinOcclusion',
      ],
      env: testFolders.environment,
      // Otherwise Playwright always asks the page for the light appearance.
      colorScheme: null,
    });
    const page = await electronApplication.firstWindow();
    const testApplication = new TestApplication(electronApplication, page);
    await testApplication.waitUntilDrawn();

    return testApplication;
  }

  item(name: string): Locator {
    return this.tree
      .getByRole('treeitem')
      .filter({ has: this.page.getByText(name, { exact: true }) });
  }

  tab(name: string): Locator {
    return this.tabs.filter({ has: this.page.getByText(name, { exact: true }) });
  }

  async expectNodes(...texts: string[]): Promise<void> {
    await expect(this.nodes).toHaveText(texts);
  }

  async press(...keys: string[]): Promise<void> {
    for (const key of keys) {
      await this.page.keyboard.press(key);
    }
  }

  async type(text: string): Promise<void> {
    await this.page.keyboard.type(text);
  }

  /** Tells the page that the user has returned to the window from another program. */
  async returnToWindow(): Promise<void> {
    await this.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  }

  /** System dialogs for a folder or a file are answered at once and do not appear. */
  async answerOpenDialog(chosenPath: string): Promise<void> {
    await this.electronApplication.evaluate(({ dialog }, filePath) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [filePath] });
    }, chosenPath);
  }

  /** The user presses the button in the title bar. The window may stay open. */
  async requestClose(): Promise<void> {
    await this.electronApplication.evaluate(({ BrowserWindow }) => {
      // The answer must reach the test before the process ends.
      setImmediate(() => BrowserWindow.getAllWindows()[0]?.close());
    });
  }

  /** The whole application is asked to end, not only its window. */
  async requestQuit(): Promise<void> {
    await this.electronApplication.evaluate(({ app }) => {
      setImmediate(() => app.quit());
    });
  }

  async close(): Promise<void> {
    const closed = this.waitUntilClosed();
    await this.requestClose();
    await closed;
  }

  async waitUntilClosed(): Promise<void> {
    // Only the time of the whole test is limited.
    await this.electronApplication.waitForEvent('close', { timeout: 0 });
  }

  /** Ends what a failed test has left, without the questions of the application. */
  async stop(): Promise<void> {
    if (this.isRunning) {
      const closed = this.waitUntilClosed();
      await this.electronApplication.evaluate(({ app }) => {
        setImmediate(() => app.exit());
      });
      await closed;
    }
  }

  /** Chromium drops keys that arrive before the page is drawn for the first time. */
  private async waitUntilDrawn(): Promise<void> {
    await expect
      .poll(() =>
        this.electronApplication.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0]?.isVisible(),
        ),
      )
      .toBe(true);
    await expect(this.page.getByText('Opening the library…')).toBeHidden();
    await this.page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );
  }
}

interface Fixtures {
  testFolders: TestFolders;
  startApplication: () => Promise<TestApplication>;
  /** Starts with a library that has the note “Plan” with the id `aaaaaaaa`, ready for typing. */
  startWithNote: (text: string) => Promise<TestApplication>;
}

export const test = base.extend<Fixtures>({
  // Playwright requires this pattern even when nothing is needed.
  // eslint-disable-next-line no-empty-pattern
  testFolders: async ({}, use) => {
    const testFolders = await TestFolders.create();
    await use(testFolders);
    await fs.rm(testFolders.rootPath, { recursive: true, force: true, maxRetries: 10 });
  },

  startApplication: async ({ testFolders }, use) => {
    const testApplications: TestApplication[] = [];

    await use(async () => {
      const testApplication = await TestApplication.start(testFolders);
      testApplications.push(testApplication);

      return testApplication;
    });

    for (const testApplication of testApplications) {
      await testApplication.stop();
    }
  },

  startWithNote: async ({ testFolders, startApplication }, use) => {
    await use(async (text) => {
      const { libraryPath } = testFolders;
      await writeLibrary(libraryPath, [{ id: 'aaaaaaaa', name: 'Plan', text }]);
      await testFolders.writeSettings({ libraryPath });
      await testFolders.writeLocalState({ lastOpenedNote: { bookId, noteId: 'aaaaaaaa' } });
      const testApplication = await startApplication();
      await expect(testApplication.activeNode).toBeFocused();

      return testApplication;
    });
  },
});

export { expect };
