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

test('Tab changes the depth when there is no suggestion', async ({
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
  await application.press('Tab');
  await expect.poll(readFile).toBe('настройка\n\tнаст\nнастройки\n\tнастройку\n');

  // So does a movement of the cursor.
  await application.type(' нас');
  await expect(completion).toBeVisible();
  await application.press('Home', 'End');
  await expect(completion).toBeHidden();
  await application.press('Shift+Tab');
  await expect.poll(readFile).toBe('настройка\nнаст нас\nнастройки\n\tнастройку\n');
});

test('the completion can be switched off', async ({ testFolders, startWithNote }) => {
  const application = await startWithNote('настройка\nTwo\n');
  const completion = application.page.locator('.completion');
  await application.press('Enter');
  await application.type('нас');
  await expect(completion).toBeVisible();

  await application.press('Control+,');
  await application.page.getByRole('switch', { name: 'Word completion' }).click();
  await application.press('Escape');
  await expect(application.activeNode).toBeFocused();
  await application.type(' нас');
  await application.press('Tab');
  await application.expectNodes('настройка', 'нас нас', 'Two');
  await expect(completion).toBeHidden();
  await application.close();
  expect((await testFolders.readSettings()).isWordCompletionEnabled).toBe(false);
  expect(await readNote(testFolders.libraryPath, 'aaaaaaaa')).toBe('настройка\n\tнас нас\nTwo\n');
});
