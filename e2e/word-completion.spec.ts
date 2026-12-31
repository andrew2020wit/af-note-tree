import { expect, test } from './application.ts';
import { bookId, readNote, writeLibrary } from './library-files.ts';

const notes = [
  { id: 'aaaaaaaa', name: 'Plan', text: 'One\nTwo\n' },
  { id: 'bbbbbbbb', name: 'Settings', text: 'настройка\nнастройки\n\tнастройку\n' },
];

test('Tab accepts the common beginning of the words of the book', async ({
  testFolders,
  startApplication,
}) => {
  const { libraryPath } = testFolders;
  await writeLibrary(libraryPath, notes);
  await testFolders.writeSettings({ libraryPath });
  await testFolders.writeLocalState({ lastOpenedNote: { bookId, noteId: 'aaaaaaaa' } });
  const application = await startApplication();
  await expect(application.activeNode).toBeFocused();
  const completion = application.page.locator('.completion');

  // The words may still be being counted, so the first suggestion is waited for.
  await expect(async () => {
    await application.type(' нас');
    await expect(completion).toHaveText('тройк', { timeout: 200 });
  }).toPass();
  await expect(completion).toBeVisible();
  await application.press('Control+a');
  await application.type('Моя нас');
  await expect(completion).toBeVisible();

  // It goes on right after the typed letters, on the same line, and does not move the text.
  const cursorRect = (await application.page.locator('.cursor').boundingBox())!;
  const completionRect = (await completion.boundingBox())!;
  expect(Math.abs(completionRect.x - cursorRect.x)).toBeLessThan(4);
  expect(completionRect.y).toBeLessThanOrEqual(cursorRect.y);
  expect(completionRect.y + completionRect.height).toBeGreaterThan(cursorRect.y);

  await application.press('Tab');
  await expect(completion).toBeHidden();
  await application.type('и');
  await application.expectNodes('Моя настройки', 'Two');
  await expect.poll(() => readNote(libraryPath, 'aaaaaaaa')).toBe('Моя настройки\nTwo\n');

  // The letter is a step of its own, and then the suggestion.
  await application.press('Control+z', 'Control+z');
  await application.expectNodes('Моя нас', 'Two');
  await expect(completion).toBeHidden();
});

test('Tab and Shift+Tab change the depth only at the start of a node', async ({
  testFolders,
  startApplication,
}) => {
  const { libraryPath } = testFolders;
  await writeLibrary(libraryPath, notes);
  await testFolders.writeSettings({ libraryPath });
  await testFolders.writeLocalState({ lastOpenedNote: { bookId, noteId: 'bbbbbbbb' } });
  const application = await startApplication();
  await expect(application.activeNode).toBeFocused();
  const completion = application.page.locator('.completion');
  const readFile = (): Promise<string> => readNote(libraryPath, 'bbbbbbbb');

  // The words of the same note are counted at once.
  await application.press('Enter');
  await application.type('нас');
  await expect(completion).toHaveText('тройк');

  // Escape hides it until the end of the word.
  await application.press('Escape');
  await expect(completion).toBeHidden();
  await application.type('т');
  await expect(completion).toBeHidden();
  // There is nothing to accept at the end of the text, so the first Tab does nothing.
  await application.press('Tab', 'Home', 'Tab', 'End');
  await expect.poll(readFile).toBe('настройка\n\tнаст\nнастройки\n\tнастройку\n');

  // So does a movement of the cursor.
  await application.type(' нас');
  await expect(completion).toBeVisible();
  await application.press('Home', 'End');
  await expect(completion).toBeHidden();
  await application.press('Shift+Tab');
  await application.type('x');
  await expect.poll(readFile).toBe('настройка\n\tнаст нас => x\nнастройки\n\tнастройку\n');
  await application.press('Home', 'Shift+Tab');
  await expect.poll(readFile).toBe('настройка\nнаст нас => x\nнастройки\n\tнастройку\n');
});

test('the completion and the text for Shift+Tab can be changed', async ({
  testFolders,
  startWithNote,
}) => {
  const application = await startWithNote('настройка\nTwo\n');
  const completion = application.page.locator('.completion');
  await application.press('Enter');
  await application.type('нас');
  await expect(completion).toBeVisible();

  await application.press('Control+,');
  await application.page.getByRole('switch', { name: 'Word completion' }).click();
  await application.page.getByRole('textbox', { name: 'Shift+Tab inserts' }).fill(' - ');
  await application.press('Escape');
  await expect(application.activeNode).toBeFocused();
  await application.type(' нас');
  await application.press('Tab', 'Shift+Tab');
  await application.type('x');
  await application.expectNodes('настройка', 'нас нас - x', 'Two');
  await expect(completion).toBeHidden();
  await application.close();
  expect(await testFolders.readSettings()).toMatchObject({
    isWordCompletionEnabled: false,
    insertedText: ' - ',
  });
  expect(await readNote(testFolders.libraryPath, 'aaaaaaaa')).toBe('настройка\nнас нас - x\nTwo\n');
});
