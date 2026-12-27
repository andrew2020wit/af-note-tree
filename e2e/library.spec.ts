import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { expect, test } from './application.ts';
import { bookId, readNote, writeLibrary } from './library-files.ts';

test('notes are created, renamed, moved and deleted with the keyboard', async ({
  testFolders: { libraryPath },
  startWithNote,
}) => {
  const application = await startWithNote('First\n');
  const readBook = (): Promise<string> =>
    fs.readFile(path.join(libraryPath, bookId, 'book.json'), 'utf8');
  await application.item('Plan').click();
  // Without waiting for the field, like a user who types fast.
  await application.press('F2');
  await application.type('Renamed');
  // A new note must not lose the name that is still being typed.
  await application.press('Control+n');
  await expect(application.nameInput).toHaveValue('New note');
  await application.type('Second');
  await application.press('Enter');
  await expect(application.item('Renamed')).toBeVisible();
  await expect(application.item('Second')).toHaveAttribute('aria-level', '2');
  // The new note is ready for its text. The keys below belong to the tree.
  await expect(application.activeNode).toBeFocused();
  await application.item('Second').click();
  await expect(application.tree).toBeFocused();

  // After a renaming the focus stays in the tree.
  await application.press('F2', 'Enter');
  await expect(application.tree).toBeFocused();

  await application.press('Control+ArrowRight');
  await expect(application.item('Second')).toHaveAttribute('aria-level', '3');
  await application.press('Control+ArrowLeft', 'Control+ArrowUp');
  await expect(application.item('Second')).toHaveAttribute('aria-posinset', '1');
  await expect(application.item('Second')).toHaveAttribute('aria-level', '2');

  await application.press('Delete');
  await application.page.getByRole('button', { name: 'Delete the note' }).click();
  await expect(application.item('Second')).toHaveCount(0);
  await expect(application.item('Renamed')).toHaveAttribute('aria-selected', 'true');
  expect(await readBook()).toContain('Renamed');
  expect(await readBook()).not.toContain('Second');
  expect(await fs.readdir(path.join(libraryPath, bookId, 'data'))).toEqual(['aaaaaaaa.txt']);
});

test('a note is moved into another one with the mouse', async ({
  testFolders,
  startApplication,
}) => {
  await writeLibrary(testFolders.libraryPath, [
    { id: 'aaaaaaaa', name: 'First', text: 'One\n' },
    { id: 'bbbbbbbb', name: 'Second', text: 'Two\n' },
  ]);
  await testFolders.writeSettings({ libraryPath: testFolders.libraryPath });
  await testFolders.writeLocalState({ expandedItemKeys: [bookId] });
  const application = await startApplication();
  const { mouse } = application.page;
  const secondBox = (await application.item('Second').boundingBox())!;
  const firstBox = (await application.item('First').boundingBox())!;
  await mouse.move(secondBox.x + 80, secondBox.y + secondBox.height / 2);
  await mouse.down();
  await mouse.move(firstBox.x + 80, firstBox.y + firstBox.height / 2, { steps: 5 });
  await mouse.up();

  await expect(application.item('Second')).toHaveAttribute('aria-level', '3');
});

test('another library replaces the current one after everything is written', async ({
  testFolders,
  startWithNote,
}) => {
  const application = await startWithNote('First\n');
  const otherLibraryPath = path.join(testFolders.rootPath, 'other');
  // The same ids, like in a copy of the library.
  await writeLibrary(otherLibraryPath, [{ id: 'aaaaaaaa', name: 'Other', text: 'Theirs\n' }]);
  await application.answerOpenDialog(otherLibraryPath);
  await application.type(' mine');
  await application.press('Control+,');
  const libraryButton = application.page.getByRole('button', { name: 'Open another library…' });
  await libraryButton.click();

  await application.expectNodes('Theirs');
  await expect(application.page.getByRole('button', { name: 'Undo' })).toBeHidden();
  // Until the change is finished, the window does not react to keys.
  await expect(libraryButton).toBeFocused();
  await application.press('Escape');
  await expect(application.item('Other')).toHaveAttribute('aria-selected', 'true');
  await expect(application.page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  expect(await readNote(testFolders.libraryPath, 'aaaaaaaa')).toBe('First mine\n');
  expect(await readNote(otherLibraryPath, 'aaaaaaaa')).toBe('Theirs\n');
  expect((await testFolders.readSettings()).libraryPath).toBe(otherLibraryPath);
});
