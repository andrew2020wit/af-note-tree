import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { expect, test, type TestApplication } from './application.ts';
import { bookId, writeLibrary } from './library-files.ts';

test.skip(process.platform !== 'win32', 'Only Windows tells the language of the keyboard');

const layouts = { en: 0x0409_0409, ru: 0x0419_0419, uk: 0x0422_0422 };

/**
 * Sends the messages that Windows sends after a switch of the layout. The real layout belongs to the
 * user and stays the same.
 */
async function sendLayouts(
  { electronApplication }: TestApplication,
  ...languages: (keyof typeof layouts)[]
): Promise<void> {
  const windowHandle = await electronApplication.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.getNativeWindowHandle().readUInt32LE(),
  );
  const script = `
    $user32 = Add-Type -PassThru -Namespace Test -Name User32 -MemberDefinition '
      [DllImport("user32.dll")]
      public static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);'
    foreach ($layout in ${languages.map((language) => layouts[language]).join(', ')}) {
      if (-not $user32::PostMessage(${windowHandle}, 0x51, 0, $layout)) { exit 1 }
    }`;
  await promisify(execFile)('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    script,
  ]);
}

test('the marker shows the language of the keyboard while the user is not typing', async ({
  startWithNote,
}) => {
  const application = await startWithNote('One\nTwo\n');
  const { page } = application;
  const marker = page.locator('.language-marker');
  const cursor = page.locator('.cursor');
  await sendLayouts(application, 'uk');
  await expect(marker).toHaveText('uk');
  await sendLayouts(application, 'ru', 'en');
  await expect(marker).toHaveText('en');
  await expect(marker).toBeVisible();

  // Below the cursor inside the text, to the right of it at the end.
  const getPlaces = async (): Promise<{ marker: DOMRect; cursor: DOMRect }> => {
    await expect(marker).toBeVisible();

    return {
      marker: (await marker.boundingBox()) as DOMRect,
      cursor: (await cursor.boundingBox()) as DOMRect,
    };
  };
  // It stays while the cursor moves.
  await application.press('Home');
  const inside = await getPlaces();
  expect(inside.marker.y).toBeGreaterThanOrEqual(inside.cursor.y + inside.cursor.height - 1);
  await application.press('End');
  const atEnd = await getPlaces();
  expect(atEnd.marker.x).toBeGreaterThan(atEnd.cursor.x + atEnd.cursor.width);
  expect(atEnd.marker.y).toBeGreaterThan(atEnd.cursor.y);

  await application.type('!');
  await expect(marker).toBeHidden();
  await expect(marker).toBeVisible();
  // Another layout is shown without waiting.
  await application.press('Backspace');
  await application.type('!');
  await expect(marker).toBeHidden();
  await sendLayouts(application, 'uk');
  await expect(marker).toHaveText('uk');
  await expect(marker).toBeVisible();

  // It is not needed while the user cannot type into the note.
  await application.press('Control+f');
  await expect(marker).toBeHidden();
  await application.press('Escape');
  await expect(marker).toBeVisible();
  await application.press('Control+a');
  await expect(marker).toBeHidden();
  await application.expectNodes('One!', 'Two');
});

test('another language is shown without waiting', async ({ testFolders, startApplication }) => {
  const { libraryPath } = testFolders;
  await writeLibrary(libraryPath, [{ id: 'aaaaaaaa', name: 'Plan', text: 'One\n' }]);
  // The marker cannot appear by itself during the test.
  await testFolders.writeSettings({ libraryPath, languageMarkerSeconds: 60 });
  await testFolders.writeLocalState({ lastOpenedNote: { bookId, noteId: 'aaaaaaaa' } });
  const application = await startApplication();
  await expect(application.activeNode).toBeFocused();
  const marker = application.page.locator('.language-marker');

  // The language that the user really has may be any of them.
  await sendLayouts(application, 'en');
  await expect(marker).toHaveText('en');

  for (const language of ['uk', 'ru', 'en'] as const) {
    await application.type('!');
    await expect(marker).toBeHidden();
    await sendLayouts(application, language);
    await expect(marker).toBeVisible();
    await expect(marker).toHaveText(language);
  }
});

test('the marker can be switched off', async ({ testFolders, startWithNote, startApplication }) => {
  const application = await startWithNote('One\n');
  const marker = application.page.locator('.language-marker');
  await sendLayouts(application, 'uk');
  await expect(marker).toBeVisible();
  await application.press('Control+,');
  await application.page.getByRole('switch', { name: 'Keyboard language' }).click();
  await application.press('Escape');
  await expect(application.activeNode).toBeFocused();
  await expect(marker).toBeHidden();
  await application.close();
  expect((await testFolders.readSettings()).isLanguageMarkerEnabled).toBe(false);

  const nextRun = await startApplication();
  await sendLayouts(nextRun, 'uk');
  await nextRun.type('!');
  await nextRun.expectNodes('One!');
  await expect(nextRun.page.locator('.language-marker')).toBeHidden();
});
