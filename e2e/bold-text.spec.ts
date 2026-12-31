import type { Page } from '@playwright/test';

import { expect, test, type TestApplication } from './application.ts';
import { readNote } from './library-files.ts';

type ClipboardContent = Record<string, string>;

async function copy(page: Page): Promise<ClipboardContent> {
  return page.evaluate(() => {
    const clipboardData = new DataTransfer();
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }),
    );

    return Object.fromEntries(
      clipboardData.types.map((type) => [type, clipboardData.getData(type)]),
    );
  });
}

/** A paste event with its own data. The clipboard of the user stays as it is. */
async function paste(page: Page, content: ClipboardContent): Promise<void> {
  await page.evaluate((pastedContent) => {
    const clipboardData = new DataTransfer();

    for (const [type, data] of Object.entries(pastedContent)) {
      clipboardData.setData(type, data);
    }

    document.activeElement?.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, content);
}

/** Where the application draws the cursor, from the left edge of the text and from its top. */
async function getCursorPlace(application: TestApplication): Promise<{ x: number; y: number }> {
  return application.page.evaluate(() => {
    const cursorRect = document.querySelector('.cursor')!.getBoundingClientRect();
    const textRect = document.querySelector('[contenteditable]')!.getBoundingClientRect();

    return { x: cursorRect.left - textRect.left, y: cursorRect.top - textRect.top };
  });
}

/** The browser moves its cursor by itself, and the drawn one follows it a frame later. */
async function waitForAnotherCursorPlace(
  application: TestApplication,
  previousPlace: { x: number; y: number },
): Promise<{ x: number; y: number }> {
  const place = await application.page.waitForFunction(({ x, y }) => {
    const cursorRect = document.querySelector('.cursor')!.getBoundingClientRect();
    const textRect = document.querySelector('[contenteditable]')!.getBoundingClientRect();
    const nextPlace = { x: cursorRect.left - textRect.left, y: cursorRect.top - textRect.top };

    return nextPlace.x === x && nextPlace.y === y ? null : nextPlace;
  }, previousPlace);

  return (await place.jsonValue())!;
}

test('text becomes bold with Ctrl+B and stays bold after a restart', async ({
  testFolders,
  startWithNote,
  startApplication,
}) => {
  const application = await startWithNote('One two\n');
  const boldText = application.page.locator('.text b');
  await application.press('Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Control+b');
  await expect(boldText).toHaveText('two');

  // Typing goes on in bold until the format is switched off.
  await application.press('End');
  await application.type(' x');
  await application.press('Control+b');
  await application.type(' y');
  await expect(boldText).toHaveText('two x');
  await application.expectNodes('One two x y');
  await expect
    .poll(() => readNote(testFolders.libraryPath, 'aaaaaaaa'))
    .toBe('One <b>two x</b> y\n');

  await application.close();
  const nextApplication = await startApplication();
  await expect(nextApplication.page.locator('.text b')).toHaveText('two x');
  await nextApplication.press('Control+a', 'Control+b', 'Control+b');
  await expect(nextApplication.page.locator('.text b')).toHaveCount(0);
});

test('letters are typed and deleted at the edges of bold text', async ({ startWithNote }) => {
  const application = await startWithNote('a<b>bc</b>d\n');
  const boldText = application.page.locator('.text b');
  await application.press('Home', 'ArrowRight');
  await application.type('1');
  await expect(boldText).toHaveText('bc');
  await application.press('ArrowRight', 'ArrowRight');
  await application.type('2');
  await expect(boldText).toHaveText('bc2');
  await application.press('ArrowRight');
  await application.type('3');
  await application.expectNodes('a1bc2d3');

  await application.press('Home', 'Delete', 'Delete', 'Delete');
  await expect(boldText).toHaveText('c2');
  await application.press('End', 'Backspace', 'Backspace', 'Backspace');
  await expect(boldText).toHaveText('c');
  await application.press('Backspace');
  await application.expectNodes('');
});

test('the cursor goes through wrapped text with bold parts', async ({ startWithNote }) => {
  const words = Array.from({ length: 32 }, (_, i) =>
    i % 3 === 0 ? `<b>word${i}</b>` : `word${i}`,
  );
  const application = await startWithNote(`${words.join(' ')}\n`);
  const { length } = (await application.activeNode.textContent()) ?? '';
  await application.press('Control+Home');
  let place = await getCursorPlace(application);
  const firstTop = place.y;
  let lineCount = 1;

  for (let i = 0; i < length; i++) {
    await application.press('ArrowRight');
    const nextPlace = await waitForAnotherCursorPlace(application, place);
    const isNextLine = nextPlace.y > place.y + 5;
    lineCount += isNextLine ? 1 : 0;

    // Bold letters must not move the cursor up or down in the line.
    expect(isNextLine || Math.abs(nextPlace.y - place.y) < 5, `line of letter ${i}`).toBe(true);
    expect(isNextLine ? nextPlace.x < 30 : nextPlace.x > place.x, `letter ${i}`).toBe(true);
    place = nextPlace;
  }

  expect(lineCount).toBeGreaterThan(2);

  for (let i = 1; i < lineCount; i++) {
    await application.press('ArrowUp');
  }

  expect(Math.abs((await getCursorPlace(application)).y - firstTop)).toBeLessThan(2);
  await application.press('Home');
  expect((await getCursorPlace(application)).x).toBeLessThan(2);
});

test('the format is copied inside the application, and other programs get only text', async ({
  startWithNote,
}) => {
  const application = await startWithNote('One <b>two</b>\n');
  await application.press('Control+a');
  const content = await copy(application.page);
  expect(content['text/plain']).toBe('One two');

  await application.press('End', 'Enter');
  await paste(application.page, content);
  await expect(application.page.locator('.text b')).toHaveText(['two', 'two']);

  await application.press('Enter');
  await paste(application.page, {
    'text/plain': '<b>x</b>',
    'text/html': '<b>x</b><img src=x onerror="document.title = 1">',
  });
  await application.expectNodes('One two', 'One two', '<b>x</b>');
});

test('tags in a file never become a part of the page', async ({ testFolders, startWithNote }) => {
  const attack = 'globalThis.isAttacked = true';
  const noteText = [
    `<script>${attack}</script>`,
    `Picture<img src=x onerror="${attack}">`,
    `<b onmouseover="${attack}" style="position: fixed">Bold</b>`,
    `<svg onload="${attack}"><iframe srcdoc="<script>parent.${attack}</script>"></iframe></svg>End`,
    `<scr<b></b>ipt>${attack}</script>`,
    '&lt;img src=x>',
    '',
  ].join('\n');
  const application = await startWithNote(noteText);
  const { page } = application;
  await expect(application.nodes.nth(1)).toHaveText('Picture');
  await expect(application.nodes.nth(5)).toHaveText('<img src=x>');
  await page.locator('.text b').first().hover();

  const pageContent = await page.evaluate(() => ({
    tagNames: [...new Set([...document.querySelectorAll('.text *')].map((node) => node.tagName))],
    attributeCount: [...document.querySelectorAll('.text *')].flatMap((node) =>
      node.getAttributeNames(),
    ).length,
    isAttacked: 'isAttacked' in globalThis,
  }));
  expect(pageContent).toEqual({ tagNames: ['B'], attributeCount: 0, isAttacked: false });

  // Opening a note is not a reason to write its file.
  expect(await readNote(testFolders.libraryPath, 'aaaaaaaa')).toBe(noteText);
  await application.press('Control+Home', 'Shift+ArrowRight', 'Control+b');
  await expect
    .poll(() => readNote(testFolders.libraryPath, 'aaaaaaaa'))
    .toContain('\nPicture\n<b>Bold</b>\n');
});

test('the page cannot make HTML from a string', async ({ startWithNote }) => {
  const application = await startWithNote('Text\n');
  const errorName = await application.page.evaluate(() => {
    try {
      document.createElement('div').innerHTML = '<i>text</i>';

      return null;
    } catch (error) {
      return (error as Error).name;
    }
  });

  expect(errorName).toBe('TypeError');
});
