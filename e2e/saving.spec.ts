import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { expect, test, type TestApplication } from './application.ts';
import {
  bookId,
  getNotePath,
  readNote,
  runGit,
  waitForCommit,
  writeLibrary,
} from './library-files.ts';

const readOnlyMode = 0o555;
const writableMode = 0o777;

test('closing right after typing loses nothing, and marks survive a restart', async ({
  testFolders: { libraryPath, environment },
  startWithNote,
  startApplication,
}) => {
  const firstRun = await startWithNote('First\nSecond\n');
  await firstRun.press('Control+s');
  await expect(firstRun.item('Plan').getByRole('img')).toHaveCount(0);
  await waitForCommit(libraryPath, environment);

  await firstRun.press('Control+End');
  await firstRun.type(' text');
  await firstRun.close();
  expect(await readNote(libraryPath, 'aaaaaaaa')).toBe('First\nSecond text\n');

  const secondRun = await startApplication();
  await expect(secondRun.item('Plan').getByRole('img', { name: 'Unsaved' })).toBeVisible();
  await expect(secondRun.activeNode).toHaveText('Second text');
});

for (const { action, startClosing } of [
  {
    action: 'closing the window',
    startClosing: (application: TestApplication) => application.requestClose(),
  },
  {
    action: 'quitting the application',
    startClosing: (application: TestApplication) => application.requestQuit(),
  },
]) {
  test(`${action} writes all changes and commits nothing`, async ({
    testFolders,
    startApplication,
  }) => {
    const { libraryPath, environment } = testFolders;
    await writeLibrary(libraryPath, [
      { id: 'aaaaaaaa', name: 'First', text: 'One\n' },
      { id: 'bbbbbbbb', name: 'Second', text: 'Two\n' },
    ]);
    // Long enough for the text to be written by closing, not by the usual autosave.
    await testFolders.writeSettings({ libraryPath, autosaveDelayMilliseconds: 10_000 });
    await testFolders.writeLocalState({
      expandedItemKeys: [bookId],
      lastOpenedNote: { bookId, noteId: 'aaaaaaaa' },
    });
    const application = await startApplication();
    await application.press('Control+s');
    await waitForCommit(libraryPath, environment);
    const commits = runGit(libraryPath, environment, 'rev-list', '--all');

    await application.type(' changed');
    await application.item('Second').click();
    await application.press('Enter');
    await application.type(' changed');
    // The name is still being typed when the window closes.
    await application.press('Control+n');
    await expect(application.nameInput).toBeFocused();
    await application.type('Third');
    const closed = application.waitUntilClosed();
    await startClosing(application);
    await closed;

    expect(await readNote(libraryPath, 'aaaaaaaa')).toBe('One changed\n');
    expect(await readNote(libraryPath, 'bbbbbbbb')).toBe('Two changed\n');
    expect(await fs.readFile(path.join(libraryPath, bookId, 'book.json'), 'utf8')).toContain(
      '"Third"',
    );
    expect(runGit(libraryPath, environment, 'rev-list', '--all')).toBe(commits);
    // Nothing is prepared for a commit either.
    expect(runGit(libraryPath, environment, 'diff', '--cached', '--name-only')).toBe('');
    expect(runGit(libraryPath, environment, 'diff', '--name-only').trim().split('\n')).toEqual([
      `${bookId}/book.json`,
      `${bookId}/data/aaaaaaaa.txt`,
      `${bookId}/data/bbbbbbbb.txt`,
    ]);
  });
}

test('a full save commits everything with the date and time', async ({
  testFolders: { libraryPath, environment },
  startWithNote,
}) => {
  const application = await startWithNote('First\n');
  await application.type(' changed');
  await application.press('Control+s');
  await expect(
    application.page.getByRole('button', { name: 'Save everything' }),
  ).toHaveAccessibleName('Save everything');

  const committedText = runGit(
    libraryPath,
    environment,
    'show',
    `main:${bookId}/data/aaaaaaaa.txt`,
  );
  expect(committedText).toBe('First changed\n');
  const messages = runGit(libraryPath, environment, 'log', '--format=%s').trim().split('\n');
  expect(messages).toEqual([expect.stringMatching(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/)]);

  // Undo works past the save, and the note becomes unsaved again.
  await application.press('Control+z');
  await expect(application.item('Plan').getByRole('img', { name: 'Unsaved' })).toBeVisible();
});

test('closing right after a full save does not prevent the commit', async ({
  testFolders: { libraryPath, environment },
  startWithNote,
}) => {
  const application = await startWithNote('First\n');
  await application.type(' changed');
  await application.press('Control+s');
  await application.close();

  expect(runGit(libraryPath, environment, 'show', `main:${bookId}/data/aaaaaaaa.txt`)).toBe(
    'First changed\n',
  );
  expect(runGit(libraryPath, environment, 'status', '--porcelain')).toBe('');
});

test('a missing identity of git is explained, and the text is on disk', async ({
  testFolders: { libraryPath, environment },
  startWithNote,
}) => {
  await fs.writeFile(environment['GIT_CONFIG_GLOBAL']!, '');
  const application = await startWithNote('First\n');
  await application.type(' changed');
  await application.press('Control+s');

  await expect(application.page.getByText('git does not know who you are')).toBeVisible();
  expect(await readNote(libraryPath, 'aaaaaaaa')).toBe('First changed\n');
});

test('without git the text is saved, and the user is told why there is no commit', async ({
  testFolders: { libraryPath, environment },
  startWithNote,
}) => {
  for (const name of Object.keys(environment)) {
    if (name.toUpperCase() === 'PATH') {
      environment[name] = path.dirname(libraryPath);
    }
  }

  const application = await startWithNote('First\n');
  await application.type(' changed');
  await application.press('Control+s');

  await expect(application.page.getByText('git was not found on this computer')).toBeVisible();
  expect(await readNote(libraryPath, 'aaaaaaaa')).toBe('First changed\n');
});

test('a change from outside appears when the user returns', async ({
  testFolders: { libraryPath },
  startWithNote,
}) => {
  const application = await startWithNote('First\n');
  await fs.writeFile(getNotePath(libraryPath, 'aaaaaaaa'), 'Other\r\n\tChild\r\n');
  await application.returnToWindow();
  await application.expectNodes('Other', 'Child');
  await expect(application.page.getByRole('alertdialog')).toBeHidden();
});

for (const { button, text } of [
  { button: 'Keep my version', text: 'First mine\n' },
  { button: 'Keep the version on disk', text: 'Theirs\n' },
]) {
  test(`a conflict is decided by the user: ${button}`, async ({
    testFolders: { libraryPath },
    startWithNote,
  }) => {
    const application = await startWithNote('First\n');
    await fs.writeFile(getNotePath(libraryPath, 'aaaaaaaa'), 'Theirs\n');
    await application.type(' mine');

    // Autosave finds the difference and does not write.
    const dialog = application.page.getByRole('alertdialog', { name: 'Which version' });
    await expect(dialog).toContainText('First mine');
    await expect(dialog).toContainText('Theirs');
    expect(await readNote(libraryPath, 'aaaaaaaa')).toBe('Theirs\n');

    await dialog.getByRole('button', { name: button }).click();
    await expect(dialog).toBeHidden();
    await application.expectNodes(text.trim());
    await expect.poll(() => readNote(libraryPath, 'aaaaaaaa')).toBe(text);
    // The user goes on typing at once.
    await expect(application.activeNode).toBeFocused();
  });
}

test('a note deleted from outside is restored on closing', async ({
  testFolders: { libraryPath },
  startWithNote,
}) => {
  const application = await startWithNote('First\n');
  await fs.rm(path.join(libraryPath, bookId), { recursive: true });
  await application.type(' mine');
  const closed = application.waitUntilClosed();
  await application.requestClose();
  await application.page.getByRole('button', { name: 'Write my version' }).click();
  await closed;

  expect(await readNote(libraryPath, 'aaaaaaaa')).toBe('First mine\n');
});

test('the window stays open while the text cannot be written', async ({
  testFolders: { libraryPath },
  startWithNote,
}) => {
  const application = await startWithNote('First\n');
  const notePath = getNotePath(libraryPath, 'aaaaaaaa');
  // Windows does not replace a read-only file. Other systems look only at the mode of the folder.
  const lockedPath = process.platform === 'win32' ? notePath : path.dirname(notePath);
  await fs.chmod(lockedPath, readOnlyMode);
  await application.type(' mine');
  await expect(application.page.getByText('Could not write the note “Plan” to disk')).toBeVisible();
  await expect(application.item('Plan').getByRole('img')).toHaveAccessibleName(
    'Not written to disk',
  );

  await application.requestClose();
  const dialog = application.page.getByRole('alertdialog', { name: 'Some changes could not' });
  await expect(dialog).toContainText('The note “Plan” in the book “Work”');
  await dialog.getByRole('button', { name: 'Keep open' }).click();
  await expect(application.activeNode).toBeFocused();
  await application.type(' and more');

  await application.requestClose();
  await expect(dialog).toBeVisible();
  await fs.chmod(lockedPath, writableMode);
  const closed = application.waitUntilClosed();
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await closed;
  expect(await readNote(libraryPath, 'aaaaaaaa')).toBe('First mine and more\n');
});
