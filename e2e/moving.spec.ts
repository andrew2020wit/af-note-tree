import type { Page } from '@playwright/test';

import { expect, test, type TestApplication } from './application.ts';
import { readNote } from './library-files.ts';

interface Point {
  x: number;
  y: number;
}

/** The place before a character of a visible node. */
async function findPoint(
  application: TestApplication,
  nodeIndex: number,
  offset: number,
): Promise<Point> {
  return application.nodes.nth(nodeIndex).evaluate((element, characterOffset) => {
    const range = document.createRange();
    range.setStart(element.firstChild!, characterOffset);
    const { left, top, bottom } = range.getClientRects()[0]!;

    return { x: left, y: (top + bottom) / 2 };
  }, offset);
}

async function drag(page: Page, from: Point, to: Point): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
}

test('selected text is moved into another node', async ({ testFolders, startWithNote }) => {
  const application = await startWithNote('one two three\nfour\n');
  const { page } = application;
  const dropMark = page.locator('.drop-mark');
  await application.press('Home', ...Array.from({ length: 4 }, () => 'ArrowRight'));
  await application.press(...Array.from({ length: 4 }, () => 'Shift+ArrowRight'));
  const start = await findPoint(application, 0, 5);
  const end = await findPoint(application, 1, 0);

  await drag(page, start, end);
  await expect(dropMark).toBeVisible();
  await application.press('Escape');
  await expect(dropMark).toBeHidden();
  await page.mouse.up();
  await application.expectNodes('one two three', 'four');

  await drag(page, start, end);
  await expect(dropMark).toBeVisible();
  await page.mouse.up();
  await expect(dropMark).toBeHidden();
  await application.expectNodes('one three', 'two four');
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('two ');
  await expect
    .poll(() => readNote(testFolders.libraryPath, 'aaaaaaaa'))
    .toBe('one three\ntwo four\n');

  // One step, and nothing else to undo.
  await application.press('Control+z', 'Control+z');
  await application.expectNodes('one two three', 'four');

  // A click inside the selection is still a click.
  await page.mouse.click(start.x, start.y);
  await application.type('|');
  await application.expectNodes('one t|wo three', 'four');
});

test('selected nodes are moved with their subtrees', async ({ startWithNote }) => {
  const application = await startWithNote('A\n\tA1\nB\nC\n\tC1\n');
  const { page } = application;
  const getDepths = (): Promise<string[]> =>
    page
      .locator('.node')
      .evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).style.getPropertyValue('--depth')),
      );
  await application.press('Shift+ArrowDown', 'Shift+ArrowUp');
  await expect(page.locator('.selected')).toHaveCount(2);
  const start = await findPoint(application, 0, 1);
  const lastNode = (await page.locator('.node').last().boundingBox())!;
  const bottom = lastNode.y + lastNode.height - 2;

  // Straight down keeps the level. To the right the nodes get a parent.
  await drag(page, start, { x: start.x, y: bottom });
  await page.mouse.up();
  await application.expectNodes('B', 'C', 'C1', 'A', 'A1');
  expect(await getDepths()).toEqual(['0', '0', '1', '0', '1']);
  await application.press('Control+z');
  await application.expectNodes('A', 'A1', 'B', 'C', 'C1');

  await drag(page, start, { x: start.x + 24, y: bottom });
  await page.mouse.up();
  await application.expectNodes('B', 'C', 'C1', 'A', 'A1');
  expect(await getDepths()).toEqual(['0', '0', '1', '1', '2']);
  await application.press('Control+z');

  // There is no place inside the moved nodes.
  await drag(page, start, { x: start.x, y: (await findPoint(application, 1, 0)).y + 2 });
  await expect(page.locator('.drop-mark')).toBeHidden();
  await page.mouse.up();
  await application.expectNodes('A', 'A1', 'B', 'C', 'C1');
});

test('the note scrolls while something is dragged to its edge', async ({ startWithNote }) => {
  const lines = Array.from({ length: 50 }, (_, i) => `Line ${i}`);
  const application = await startWithNote(`${lines.join('\n')}\n`);
  const { page } = application;
  await application.press('Shift+Home');
  const start = await findPoint(application, 0, 2);
  const { height } = await page.evaluate(() => ({ height: window.innerHeight }));
  await drag(page, start, { x: start.x, y: height - 3 });
  // Every frame scrolls by a few pixels, so a slow computer needs more time than usual.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const { scrollTop, clientHeight, scrollHeight } = document.querySelector('.scroll-area')!;

          return scrollTop + clientHeight >= scrollHeight - 1;
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
  await page.mouse.up();

  await application.expectNodes(...lines.slice(1, -1), 'LiLine 0ne 49');
});
