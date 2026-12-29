import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { expect, test, type TestApplication } from './application.ts';
import { bookId, getNotePath, readNote, type TestNote, writeLibrary } from './library-files.ts';

const longText = Array.from({ length: 200 }, (_, i) => `Line ${i}\n`).join('');

const notes: TestNote[] = [
  { id: 'aaaaaaaa', name: 'First', text: longText },
  { id: 'bbbbbbbb', name: 'Second', text: 'Two\n' },
  { id: 'cccccccc', name: 'Third', text: 'Three\n' },
  { id: 'dddddddd', name: 'Fourth', text: 'Four\n' },
];

/** The first note is open. Its text is longer than the window. */
const startWithNotes = test.extend<{ application: TestApplication }>({
  application: async ({ testFolders, startApplication }, use) => {
    const { libraryPath } = testFolders;
    await writeLibrary(libraryPath, notes);
    await testFolders.writeSettings({ libraryPath });
    await testFolders.writeLocalState({
      lastOpenedNote: { bookId, noteId: 'aaaaaaaa' },
      expandedItemKeys: [bookId],
    });
    const application = await startApplication();
    await expect(application.activeNode).toBeFocused();
    await use(application);
  },
});

/** The names, with the current tab in brackets. */
async function expectTabs(application: TestApplication, ...names: string[]): Promise<void> {
  await expect
    .poll(() =>
      application.tabs.evaluateAll((tabs) =>
        tabs.map((tab) => {
          const name = tab.querySelector('.name')?.textContent ?? '';

          return tab.getAttribute('aria-selected') === 'true' ? `[${name}]` : name;
        }),
      ),
    )
    .toEqual(names);
}

startWithNotes(
  'the tree shows notes in one tab until they get their own',
  async ({ application }) => {
    await application.item('Second').click();
    await application.expectNodes('Two');
    await expectTabs(application);

    await application.item('Third').click({ modifiers: ['ControlOrMeta'] });
    await expectTabs(application, 'Second', '[Third]');
    await application.item('Fourth').click();
    await expectTabs(application, '[Fourth]', 'Third');

    // Going through the tree with the keyboard keeps the note that has its own tab.
    await application.press('ArrowUp');
    await expectTabs(application, 'Fourth', '[Third]');
    await application.press('ArrowUp', 'Control+Enter');
    await expectTabs(application, '[Second]', 'Third');
    await expect(application.activeNode).toBeFocused();
    await application.item('Fourth').click();
    await expectTabs(application, 'Second', 'Third', '[Fourth]');
  },
);

startWithNotes('the note fills the window with and without the strip', async ({ application }) => {
  const { page } = application;
  const getEdges = (): Promise<number[]> =>
    page.evaluate(() => {
      const { top, bottom } = document.querySelector('.scroll-area')!.getBoundingClientRect();
      const panelBottom = document.querySelector('nav')!.getBoundingClientRect().bottom;

      return [top, bottom - window.innerHeight, panelBottom - window.innerHeight].map((value) =>
        Math.abs(Math.round(value)),
      );
    });
  expect(await getEdges()).toEqual([0, 0, 0]);

  await application.item('Second').click({ modifiers: ['ControlOrMeta'] });
  await expectTabs(application, 'First', '[Second]');
  const [top, ...bottoms] = await getEdges();
  expect(top).toBeGreaterThan(30);
  expect(bottoms).toEqual([0, 0]);
});

startWithNotes(
  'keys switch and close tabs, and the text is safe',
  async ({ application, testFolders }) => {
    await application.item('Second').click({ button: 'middle' });
    await application.item('Third').click({ button: 'middle' });
    await expectTabs(application, 'First', 'Second', '[Third]');

    // Without waiting: every letter must get into the right note.
    await application.press('Control+2');
    await application.type('!');
    await application.press('Control+3');
    await application.type('?');
    await application.press('Control+9', 'Control+Tab', 'Control+Shift+Tab');
    await application.expectNodes('Three?');

    // The next tab follows the closed one, otherwise the previous one.
    await application.press('Control+w');
    await expectTabs(application, 'First', '[Second]');
    await application.expectNodes('Two!');
    await application.press('Control+w');
    // A single note needs no strip. The key never closes the window or the note.
    await expectTabs(application);
    await application.press('Control+w');
    await expect(application.activeNode).toHaveText('Line 0');

    await expect.poll(() => readNote(testFolders.libraryPath, 'bbbbbbbb')).toBe('Two!\n');
    await expect.poll(() => readNote(testFolders.libraryPath, 'cccccccc')).toBe('Three?\n');
    await application.item('Third').click();
    await application.press('Enter', 'Control+z');
    await application.expectNodes('Three');
  },
);

startWithNotes('a tab returns to the same place of its note', async ({ application }) => {
  const { page } = application;
  const getTop = async (): Promise<number> =>
    page
      .getByText('Line 150', { exact: true })
      .evaluate((element) => element.getBoundingClientRect().top);
  await application.item('Second').click({ modifiers: ['ControlOrMeta'] });
  await application.press('Control+1');
  await page.getByText('Line 150', { exact: true }).scrollIntoViewIfNeeded();
  await page.getByText('Line 150', { exact: true }).dblclick({ position: { x: 5, y: 8 } });
  await page.mouse.wheel(0, 130);
  await page.waitForFunction(
    () =>
      new Promise((resolve) => {
        const scrollArea = document.querySelector('.scroll-area')!;
        const { scrollTop } = scrollArea;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(scrollArea.scrollTop === scrollTop)),
        );
      }),
  );
  const top = await getTop();

  await application.press('Control+2');
  await application.expectNodes('Two');
  await application.press('Control+1');
  await expect(application.activeNode).toHaveText('Line 150');
  expect(Math.abs((await getTop()) - top)).toBeLessThan(1);
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('Line');

  // Also after a book took the place of the note.
  await application.item('Work').click();
  await expect(page.getByText('4 notes')).toBeVisible();
  await application.press('Control+1');
  await expect(application.activeNode).toHaveText('Line 150');
  expect(Math.abs((await getTop()) - top)).toBeLessThan(1);
});

startWithNotes(
  'tabs are moved with the mouse and stay after a restart',
  async ({ application, startApplication }) => {
    await application.item('Second').click({ modifiers: ['ControlOrMeta'] });
    await application.item('Third').click({ modifiers: ['ControlOrMeta'] });
    await application.tab('Third').hover();
    await application.page.mouse.down();
    await application.tab('First').hover({ position: { x: 5, y: 10 } });
    await application.page.mouse.up();
    await expectTabs(application, '[Third]', 'First', 'Second');

    // Escape cancels the move.
    await application.page.mouse.down();
    await application.tab('Second').hover({ position: { x: 60, y: 10 } });
    await application.press('Escape');
    await application.page.mouse.up();
    await expectTabs(application, '[Third]', 'First', 'Second');
    await application.press('Control+3');
    await expectTabs(application, 'Third', 'First', '[Second]');
    await application.close();

    const nextRun = await startApplication();
    await expect(nextRun.activeNode).toHaveText('Two');
    await expectTabs(nextRun, 'Third', 'First', '[Second]');
    // The temporary tab is still the temporary one.
    await nextRun.item('Fourth').click();
    await expectTabs(nextRun, 'Third', '[Fourth]', 'Second');
  },
);

startWithNotes('Tab in the tree goes to the last place of the cursor', async ({ application }) => {
  await application.item('Third').click();
  await application.expectNodes('Three');
  // Without waiting: the letter must get into the note, and Tab must not change it.
  await application.press('Tab', 'Home', 'ArrowRight', 'ArrowRight');
  await application.type('1');
  await application.item('Second').click();
  await application.press('Tab');
  await application.type('!');
  await application.item('Third').click();
  await application.press('Tab');
  await application.type('2');
  await application.expectNodes('Th12ree');

  // The name of a note is accepted, and typing goes on in its text.
  await application.item('Third').click();
  await application.press('F2');
  await application.type('Renamed');
  await application.press('Tab');
  await application.type('3');
  await application.expectNodes('Th123ree');
  await expect(application.item('Renamed')).toBeVisible();

  // From a book the key goes to the next control, not to the text.
  await application.item('Work').click();
  await application.press('Tab');
  await expect(application.page.getByRole('separator')).toBeFocused();
});

startWithNotes('the strip works with the keyboard and the menu', async ({ application }) => {
  await application.item('Second').click({ modifiers: ['ControlOrMeta'] });
  await application.item('Third').click({ modifiers: ['ControlOrMeta'] });
  await application.tab('Third').focus();
  await application.press('ArrowLeft');
  await expect(application.tab('Second')).toBeFocused();
  await application.expectNodes('Two');
  await application.press('Control+ArrowLeft');
  await expectTabs(application, '[Second]', 'First', 'Third');
  await application.press('Delete');
  await expect(application.tab('First')).toBeFocused();
  await expectTabs(application, '[First]', 'Third');
  await application.press('Enter');
  await expect(application.activeNode).toBeFocused();

  await application.tab('First').click({ button: 'right' });
  await application.page.getByRole('menuitem', { name: 'Keep this tab' }).click();
  await application.item('Fourth').click();
  await expectTabs(application, 'First', 'Third', '[Fourth]');
  await application.tab('First').click({ button: 'middle' });
  await expectTabs(application, 'Third', '[Fourth]');
  await application.tab('Third').click({ button: 'right' });
  await application.page.getByRole('menuitem', { name: 'Close other tabs' }).click();
  await expectTabs(application, '[Third]');
});

startWithNotes(
  'a search result opens in the temporary tab or in its own',
  async ({ application }) => {
    await application.item('Second').click({ modifiers: ['ControlOrMeta'] });
    await application.press('Control+f');
    await application.type('Four');
    await application.press('ArrowDown', 'Enter');
    await expectTabs(application, '[Fourth]', 'Second');
    await application.press('Control+f');
    await application.type('Three');
    await application.press('Control+Enter');
    await expectTabs(application, 'Fourth', 'Second', '[Third]');
    await expect(application.activeNode).toBeFocused();
  },
);

startWithNotes(
  'tabs follow renamed, deleted and changed notes',
  async ({ application, testFolders }) => {
    const { libraryPath } = testFolders;
    await application.item('Second').click({ modifiers: ['ControlOrMeta'] });
    await application.item('Third').click({ modifiers: ['ControlOrMeta'] });
    await application.press('F2');
    await expect(application.nameInput).toBeFocused();
    await application.type('Renamed');
    // A shortcut accepts the name that is being typed.
    await application.press('Control+2');
    await expectTabs(application, 'First', '[Second]', 'Renamed');

    // Another program removes one file and changes another one while it has changes here.
    await application.type(' mine');
    await fs.rm(getNotePath(libraryPath, 'cccccccc'));
    await fs.writeFile(getNotePath(libraryPath, 'bbbbbbbb'), 'Theirs\n');
    await application.press('Control+1');
    await application.returnToWindow();
    await application.page.getByRole('button', { name: 'Keep my version' }).click();
    await expect.poll(() => readNote(libraryPath, 'bbbbbbbb')).toBe('Two mine\n');
    await expect(application.tab('Renamed')).toHaveAccessibleName(/missing/);
    await expectTabs(application, '[First]', 'Second', 'Renamed');

    await application.item('Second').click();
    await application.press('Delete');
    await application.page.getByRole('button', { name: 'Delete the note' }).click();
    await expectTabs(application, 'First', '[Renamed]');
  },
);

startWithNotes('another library starts with its own tabs', async ({ application, testFolders }) => {
  const otherPath = path.join(testFolders.rootPath, 'other');
  await writeLibrary(otherPath, [{ id: 'eeeeeeee', name: 'Other', text: 'Other text\n' }], 'Home');
  await application.item('Second').click({ modifiers: ['ControlOrMeta'] });
  await application.press('Enter');
  await application.type('!');
  await application.answerOpenDialog(otherPath);
  await application.press('Control+,');
  await application.page.getByRole('button', { name: 'Open another library…' }).click();
  await expect(application.page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expectTabs(application);
  expect(await readNote(testFolders.libraryPath, 'bbbbbbbb')).toBe('Two!\n');
});
