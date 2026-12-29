import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { expect, test } from './application.ts';
import { readAllNotes, writeLibrary } from './library-files.ts';

test('the first start leads to a book with a note, and the next start returns to it', async ({
  testFolders,
  startApplication,
}) => {
  const firstRun = await startApplication();
  await expect(firstRun.page.getByRole('heading')).toHaveText('Welcome to AF Note Tree');
  const [title, version] = await firstRun.electronApplication.evaluate(({ app, BrowserWindow }) => [
    BrowserWindow.getAllWindows()[0]?.getTitle(),
    app.getVersion(),
  ]);
  expect(title).toBe(`AF Note Tree ${version}`);
  await firstRun.answerOpenDialog(testFolders.libraryPath);
  await firstRun.page.getByRole('button', { name: 'Choose a folder…' }).click();

  await firstRun.page.getByRole('main').getByRole('button', { name: 'New book' }).click();
  await expect(firstRun.nameInput).toBeFocused();
  await firstRun.type('Дом');
  await firstRun.press('Enter');
  await expect(firstRun.item('Дом')).toBeVisible();

  await firstRun.press('Control+n');
  await expect(firstRun.nameInput).toBeFocused();
  await firstRun.type('Покупки');
  // Without waiting: the text must get into the new note at once.
  await firstRun.press('Enter');
  await firstRun.type('хлеб');
  await expect(firstRun.item('Покупки')).toHaveAttribute('aria-selected', 'true');
  await firstRun.press('Enter');
  await firstRun.type('молоко');
  await firstRun.close();

  expect(await readAllNotes(testFolders.libraryPath)).toEqual(['хлеб\nмолоко\n']);
  expect((await testFolders.readSettings()).libraryPath).toBe(testFolders.libraryPath);

  const secondRun = await startApplication();
  await expect(secondRun.item('Покупки')).toHaveAttribute('aria-selected', 'true');
  await secondRun.expectNodes('хлеб', 'молоко');
  await expect(secondRun.activeNode).toHaveText('молоко');
  await secondRun.type(' и сыр');
  await secondRun.expectNodes('хлеб', 'молоко и сыр');
});

test('a folder with other files is opened only after a confirmation', async ({
  testFolders,
  startApplication,
}) => {
  await fs.writeFile(path.join(testFolders.libraryPath, 'report.txt'), 'text');
  const application = await startApplication();
  await application.answerOpenDialog(testFolders.libraryPath);
  await application.page.getByRole('button', { name: 'Choose a folder…' }).click();
  await expect(application.page.getByRole('heading')).toHaveText('This folder has other files');
  expect(await fs.readdir(testFolders.libraryPath)).toEqual(['report.txt']);

  await application.page.getByRole('button', { name: 'Use this folder anyway' }).click();
  await expect(application.tree).toBeVisible();
});

test('a missing library folder is reported and never created', async ({
  testFolders,
  startApplication,
}) => {
  const libraryPath = path.join(testFolders.rootPath, 'removed');
  await testFolders.writeSettings({ libraryPath });
  const application = await startApplication();
  await expect(application.page.getByRole('heading')).toHaveText(
    'The library folder was not found',
  );
  await expect(fs.access(libraryPath)).rejects.toThrow();

  await writeLibrary(libraryPath, [{ id: 'aaaaaaaa', name: 'Plan', text: 'One\n' }]);
  await application.page.getByRole('button', { name: 'Try again' }).click();
  await expect(application.item('Work')).toBeVisible();
});
