import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import {
  createPng,
  createPngChunk,
  createPngStart,
  smallPictures,
} from '../src/main/backgrounds/testing/test-pictures.ts';
import { expect, test, type TestApplication, type TestFolders } from './application.ts';
import { readAllNotes } from './library-files.ts';

const redTile = createPng(16, 16, () => [255, 0, 0, 255]);
const blueTile = createPng(16, 16, () => [0, 0, 255, 255]);

async function choosePicture(
  application: TestApplication,
  folders: TestFolders,
  name: string,
  content: Buffer,
): Promise<void> {
  const picturePath = path.join(folders.rootPath, name);
  await fs.writeFile(picturePath, content);
  await application.answerOpenDialog(picturePath);
  const button = application.page.getByRole('button', { name: /^Picture: / });
  // The picture is shown before the settings are on disk. Until then the button ignores clicks.
  await expect(button).toHaveAttribute('aria-busy', 'false');
  await button.click();
}

function listCopies({ userDataPath }: TestFolders): Promise<string[]> {
  return fs.readdir(path.join(userDataPath, 'backgrounds'));
}

/** What is really on the screen near the right edge of the note, as `red green blue`. */
function getShownColor({ electronApplication }: TestApplication): Promise<string> {
  return electronApplication.evaluate(async ({ BrowserWindow }) => {
    const image = await BrowserWindow.getAllWindows()[0]!.webContents.capturePage();
    const { width, height } = image.getSize();
    const [blue, green, red] = image
      .crop({ x: width - 30, y: Math.round(height / 2), width: 1, height: 1 })
      .toBitmap();

    return `${red} ${green} ${blue}`;
  });
}

test('a picture is copied, shown behind the note and stays after a restart', async ({
  testFolders,
  startWithNote,
  startApplication,
}) => {
  const application = await startWithNote('Text\n');
  const { page } = application;
  await application.press('Control+,');
  await page.getByRole('radio', { name: 'Light' }).check({ force: true });
  await expect.poll(() => getShownColor(application)).toBe('255 255 255');
  await choosePicture(application, testFolders, 'Red paper.png', redTile);
  await expect.poll(() => getShownColor(application)).toBe('255 0 0');
  await expect(page.getByRole('button', { name: 'Picture: Red paper.png' })).toBeFocused();
  const firstCopies = await listCopies(testFolders);
  expect(firstCopies).toHaveLength(1);

  // Another picture takes the place of the old one, also on disk.
  await choosePicture(application, testFolders, 'Red paper.png', blueTile);
  await expect.poll(() => getShownColor(application)).toBe('0 0 255');
  await expect.poll(() => listCopies(testFolders)).toHaveLength(1);
  expect(await listCopies(testFolders)).not.toEqual(firstCopies);

  await page.getByRole('spinbutton', { name: 'Picture strength' }).fill('20');
  await expect.poll(() => getShownColor(application)).toBe('204 204 255');

  // The colors of the system must not lie on a picture.
  await page.emulateMedia({ forcedColors: 'active' });
  await expect.poll(() => getShownColor(application)).toBe('255 255 255');
  await page.emulateMedia({ forcedColors: null });
  // A book has the same background as its notes.
  await application.press('Escape');
  await application.item('Work').click();
  await expect(page.getByRole('button', { name: 'New note', exact: true }).last()).toBeVisible();
  await expect.poll(() => getShownColor(application)).toBe('204 204 255');
  await application.item('Plan').click();
  await application.press('Control+,');

  // The other appearance has its own picture.
  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  await expect.poll(() => getShownColor(application)).toBe('27 30 31');
  await expect(page.getByRole('button', { name: 'Picture: choose a file' })).toBeVisible();
  await page.getByRole('radio', { name: 'Light' }).check({ force: true });
  await fs.rm(path.join(testFolders.rootPath, 'Red paper.png'));
  await application.close();

  const nextRun = await startApplication();
  await expect.poll(() => getShownColor(nextRun)).toBe('204 204 255');
  await nextRun.press('Control+,');
  await nextRun.page.getByRole('button', { name: 'Reset “Picture” to the default' }).click();
  await expect.poll(() => getShownColor(nextRun)).toBe('255 255 255');
  await expect.poll(() => listCopies(testFolders)).toEqual([]);
  expect(await testFolders.readSettings()).toMatchObject({
    lightPicture: null,
    lightPictureStrength: 100,
  });
});

test('JPEG and WebP are shown too, and other files are refused', async ({
  testFolders,
  startWithNote,
}) => {
  const application = await startWithNote('Text\n');
  const { page } = application;
  await application.press('Control+,');
  await page.getByRole('radio', { name: 'Light' }).check({ force: true });

  for (const [name, content] of Object.entries(smallPictures)) {
    // The extension does not matter.
    await choosePicture(application, testFolders, `${name}.txt`, content);
    await expect(page.getByRole('button', { name: `Picture: ${name}.txt` })).toBeVisible();
    await expect.poll(() => getShownColor(application)).not.toBe('255 255 255');
  }

  const shownColor = await getShownColor(application);
  await choosePicture(application, testFolders, 'text.png', Buffer.from('not a picture'));
  await expect(page.getByText('This file is not a picture that can be used here.')).toBeVisible();
  // The parts of the file are fine, so only the browser can tell that there are no pixels.
  const pictureWithoutPixels = Buffer.concat([
    createPngStart(16, 16),
    createPngChunk('IDAT', Buffer.from('not pixels')),
    createPngChunk('IEND'),
  ]);
  await choosePicture(application, testFolders, 'no pixels.png', pictureWithoutPixels);
  await expect(page.getByText('This picture is damaged and cannot be shown.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Picture: webpExtended.txt' })).toBeVisible();
  expect(await getShownColor(application)).toBe(shownColor);
});

test('a failed copy changes nothing and does not disturb saving', async ({
  testFolders,
  startWithNote,
}) => {
  const application = await startWithNote('Text\n');
  const { page } = application;
  // A file in place of the folder makes copying fail.
  await fs.writeFile(path.join(testFolders.userDataPath, 'backgrounds'), '');
  await application.press('Control+,');
  await choosePicture(application, testFolders, 'red.png', redTile);
  await expect(page.getByText('Could not copy the picture.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Picture: choose a file' })).toBeVisible();

  await application.press('Escape');
  await expect(application.activeNode).toBeFocused();
  await application.press('End');
  await application.type(' more');
  await application.close();
  const [text] = await readAllNotes(testFolders.libraryPath);
  expect(text).toBe('Text more\n');
});

test('without its copy the note opens with the plain background', async ({
  testFolders,
  startWithNote,
  startApplication,
}) => {
  const application = await startWithNote('Text\n');
  await application.press('Control+,');
  await application.page.getByRole('radio', { name: 'Light' }).check({ force: true });
  await choosePicture(application, testFolders, 'red.png', redTile);
  await expect.poll(() => getShownColor(application)).toBe('255 0 0');
  await application.close();
  const [fileName] = await listCopies(testFolders);
  await fs.writeFile(path.join(testFolders.userDataPath, 'backgrounds', fileName!), 'damaged');

  const nextRun = await startApplication();
  await expect(nextRun.activeNode).toBeFocused();
  await expect.poll(() => getShownColor(nextRun)).toBe('255 255 255');
  await nextRun.press('Control+,');
  await expect(
    nextRun.page.getByText('The copy of this picture is missing or damaged'),
  ).toBeVisible();

  await choosePicture(nextRun, testFolders, 'red.png', redTile);
  await expect.poll(() => getShownColor(nextRun)).toBe('255 0 0');
});
