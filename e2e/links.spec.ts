import type { Page } from '@playwright/test';

import { expect, type TestApplication, test } from './application.ts';
import { bookId, readNote, writeLibrary } from './library-files.ts';

const notes = [
  { id: 'aaaaaaaa', name: 'Plan', text: 'See ideas first\nNext\n' },
  {
    id: 'bbbbbbbb',
    name: 'Ideas',
    text: 'Fly\n',
    children: [{ id: 'cccccccc', name: 'Old', text: 'Swim\n' }],
  },
  { id: 'dddddddd', name: 'Third', text: '' },
];

const startWithNotes = test.extend<{ application: TestApplication }>({
  application: async ({ testFolders, startApplication }, use) => {
    const { libraryPath } = testFolders;
    await writeLibrary(libraryPath, notes);
    await testFolders.writeSettings({ libraryPath });
    await testFolders.writeLocalState({ lastOpenedNote: { bookId, noteId: 'aaaaaaaa' } });
    const application = await startApplication();
    await expect(application.activeNode).toBeFocused();
    await use(application);
  },
});

/** Selects the word “ideas” of the first node. */
async function selectWord(application: TestApplication): Promise<void> {
  await application.press('Control+Home', ...Array.from({ length: 4 }, () => 'ArrowRight'));
  await application.press(...Array.from({ length: 5 }, () => 'Shift+ArrowRight'));
}

function getMenuItem(page: Page, name: string) {
  return page.getByRole('menuitem', { name });
}

startWithNotes(
  'a link is made, opened and removed with the keyboard',
  async ({ application, testFolders }) => {
    const { page } = application;
    const dialog = page.getByRole('dialog', { name: 'Link to a note' });
    const link = page.locator('.text a');
    await selectWord(application);
    await application.press('Control+k');
    await expect(dialog.getByRole('option')).toHaveText(['Ideas']);
    await dialog.getByRole('button', { name: 'Clear' }).click();
    await expect(dialog.getByRole('option')).toHaveText(['Ideas', 'OldIdeas', 'Third']);
    await expect(dialog.getByRole('combobox')).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Clear' })).toBeHidden();
    await application.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(application.activeNode).toBeFocused();

    // Letters typed right after the key replace the selected text in the field.
    await application.press('Control+k');
    await application.type('old');
    await expect(dialog.getByRole('option')).toHaveCount(1);
    await application.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(link).toHaveText('ideas');
    await expect
      .poll(() => readNote(testFolders.libraryPath, 'aaaaaaaa'))
      .toBe('See <a href="cccccccc">ideas</a> first\nNext\n');

    // It must look like a link, not only be one.
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
    await expect(link).not.toHaveCSS(
      'color',
      await application.activeNode.evaluate((element) => getComputedStyle(element).color),
    );

    // The closest link of the node, wherever the cursor is.
    await application.press('End', 'Control+Enter');
    await application.expectNodes('Swim');
    await expect(application.tabs).toHaveCount(2);
    await expect(application.tab('Old')).toHaveAttribute('aria-selected', 'true');
    await application.type('!');
    await application.expectNodes('Swim!');

    await application.press('Control+1');
    await expect(application.activeNode).toHaveText('See ideas first');
    await selectWord(application);
    await application.press('Control+Shift+k');
    await expect(link).toHaveCount(0);
    await application.expectNodes('See ideas first', 'Next');
    await expect
      .poll(() => readNote(testFolders.libraryPath, 'aaaaaaaa'))
      .toBe('See ideas first\nNext\n');
  },
);

startWithNotes('the menu makes text bold and works with links', async ({ application }) => {
  const { page } = application;
  const link = page.locator('.text a');
  await application.nodes.nth(0).dblclick({ position: { x: 45, y: 12 } });
  await page
    .locator('.text')
    .nth(0)
    .click({ button: 'right', position: { x: 45, y: 12 } });
  await expect(getMenuItem(page, 'Remove the link')).toBeDisabled();
  await getMenuItem(page, 'Bold').click();
  await expect(page.locator('.text b')).toHaveText('ideas');
  await expect(application.activeNode).toBeFocused();

  // The selection is still there, also for the menu key. macOS has no such key.
  if (process.platform === 'darwin') {
    await page.locator('.text b').click({ button: 'right' });
  } else {
    await application.press('Shift+F10');
  }

  await getMenuItem(page, 'Link to a note…').click();
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.getByRole('option', { name: 'Third' }).click();
  await expect(link).toHaveText('ideas');
  await expect(link.locator('b')).toHaveText('ideas');
  await expect(application.activeNode).toBeFocused();

  // A plain click only places the cursor.
  await link.click();
  await application.expectNodes('See ideas first', 'Next');
  await link.hover();
  await expect(page.locator('.scroll-area')).toHaveAttribute('title', /^Third/);

  await application.press('Control+End');
  await link.click({ button: 'right' });
  await getMenuItem(page, 'Remove the link').click();
  await expect(link).toHaveCount(0);
  await application.press('Control+z');
  await expect(link).toHaveText('ideas');

  await link.click({ modifiers: ['ControlOrMeta'] });
  await expect(application.tab('Third')).toHaveAttribute('aria-selected', 'true');
  await expect(application.tabs).toHaveCount(2);
  await expect(application.activeNode).toBeFocused();
});

test('links from a file lead only to notes of the book and run nothing', async ({
  startWithNote,
}) => {
  const attack = 'globalThis.isAttacked = true';
  const application = await startWithNote(
    [
      `<a href="javascript:${attack}">Script</a>`,
      `<a href="https://example.com" onclick="${attack}">Site</a>`,
      `<a href="file:///C:/Windows/win.ini">File</a>`,
      `<a onmouseover="${attack}" onclick="${attack}" href="zzzzzzzz">Missing</a>`,
    ].join('\n'),
  );
  const { page, electronApplication } = application;
  const link = page.locator('.text a');
  const url = page.url();
  await application.expectNodes('Script', 'Site', 'File', 'Missing');
  await expect(link).toHaveCount(1);
  expect(await link.evaluate((element) => element.outerHTML)).toBe('<a>Missing</a>');

  for (const modifiers of [['ControlOrMeta'], ['Shift'], ['ControlOrMeta', 'Shift'], []] as const) {
    await link.click({ modifiers: [...modifiers] });
  }

  await link.click({ button: 'middle' });
  await expect(page.getByText('The note of this link is not in the book any more.')).toBeVisible();
  await application.expectNodes('Script', 'Site', 'File', 'Missing');
  await expect(application.tabs).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(electronApplication.windows()).toHaveLength(1);
  expect(await page.evaluate(() => 'isAttacked' in globalThis)).toBe(false);
});
