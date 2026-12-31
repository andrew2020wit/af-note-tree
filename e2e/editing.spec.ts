import type { Page } from '@playwright/test';

import { expect, test } from './application.ts';
import { readNote } from './library-files.ts';

/** Copied text has the line breaks of the system. */
const lineBreak = process.platform === 'win32' ? '\r\n' : '\n';

/** A paste event with its own data. The clipboard of the user stays as it is. */
async function paste(page: Page, text: string): Promise<void> {
  await page.evaluate((pastedText) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', pastedText);
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, text);
}

async function copy(page: Page): Promise<string> {
  return page.evaluate(() => {
    const clipboardData = new DataTransfer();
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }),
    );

    return clipboardData.getData('text/plain');
  });
}

test('a tree is typed with structural keys', async ({ testFolders, startWithNote }) => {
  const application = await startWithNote('');
  await application.type('Groceries');
  await application.press('Enter', 'Tab');
  await application.type('Vegetables');
  await application.press('Enter', 'Tab');
  await application.type('Carrots');
  await application.press('Enter', 'Shift+Tab');
  await application.type('Bread');
  await application.press('Enter', 'Shift+Tab');
  await application.type('Call the bank');
  await application.expectNodes('Groceries', 'Vegetables', 'Carrots', 'Bread', 'Call the bank');

  // Autosave writes it without any action.
  await expect
    .poll(() => readNote(testFolders.libraryPath, 'aaaaaaaa'))
    .toBe('Groceries\n\tVegetables\n\t\tCarrots\n\tBread\nCall the bank\n');
});

test('nodes are split and merged', async ({ startWithNote }) => {
  const application = await startWithNote('One two\n\tChild\nThree\n');
  await application.press('Home', ...Array.from({ length: 3 }, () => 'ArrowRight'));
  await application.press('Shift+Enter');
  await application.expectNodes('One', ' two', 'Child', 'Three');

  // At the start: an empty node above, which disappears when the cursor leaves it.
  await application.press('Enter');
  await application.expectNodes('One', '', 'two', 'Child', 'Three');
  await application.press('ArrowDown');
  await application.expectNodes('One', 'two', 'Child', 'Three');

  await application.press('Home', 'Backspace');
  await application.expectNodes('Onetwo', 'Child', 'Three');
  await application.type(' ');
  await application.press('End', 'Delete');
  await application.expectNodes('One twoChild', 'Three');

  await application.press('Control+z');
  await application.expectNodes('One two', 'Child', 'Three');
  await application.press('Control+Shift+z');
  await application.expectNodes('One twoChild', 'Three');
});

test('Enter adds a child to a node with children, and Shift+Enter adds a sibling', async ({
  testFolders,
  startWithNote,
}) => {
  const application = await startWithNote('One two\n\tChild\nThree\n');
  await application.press('End', 'Enter');
  await application.type('First');
  await application.press('ArrowUp', 'End', 'Shift+Enter');
  await application.type('Next');
  await application.press('Control+Home', ...Array.from({ length: 3 }, () => 'ArrowRight'));
  await application.press('Enter');
  await application.expectNodes('One', ' two', 'First', 'Child', 'Next', 'Three');

  await expect
    .poll(() => readNote(testFolders.libraryPath, 'aaaaaaaa'))
    .toBe('One\n\ttwo\n\tFirst\n\tChild\nNext\nThree\n');
});

test('the cursor moves by lines, siblings, parents and children', async ({ startWithNote }) => {
  const application = await startWithNote('A\n\tB\n\t\tC\n\tD\nE\n');
  const steps = [
    ['ArrowDown', 'B'],
    ['Alt+ArrowDown', 'D'],
    ['Alt+ArrowUp', 'B'],
    ['Alt+ArrowRight', 'C'],
    ['Alt+ArrowLeft', 'B'],
    ['Control+End', 'E'],
    ['ArrowUp', 'D'],
    ['Home', 'D'],
    ['ArrowLeft', 'C'],
    ['ArrowRight', 'D'],
    ['Control+Home', 'A'],
    ['PageDown', 'E'],
    ['PageUp', 'A'],
  ] as const;

  for (const [key, activeText] of steps) {
    await application.press(key);
    await expect(application.activeNode, `after ${key}`).toHaveText(activeText);
  }
});

test('whole nodes are selected, copied, moved and deleted', async ({ startWithNote }) => {
  const application = await startWithNote('A\n\tB\nC\nD\n');
  await application.press('Shift+ArrowDown', 'Shift+ArrowDown');
  expect(await copy(application.page)).toBe(['A', '\tB', 'C'].join(lineBreak));

  // Typing must not replace the selected nodes.
  await application.type('x');
  await application.expectNodes('A', 'B', 'C', 'D');
  await application.press('Delete');
  await application.expectNodes('D');

  await paste(application.page, 'E\r\n\tF\tG\r\nH');
  await application.expectNodes('D', 'E', 'F G', 'H');
  await application.press('Enter');
  await paste(application.page, 'one line');
  await application.press('Control+a');
  expect(await copy(application.page)).toBe('one line');
  await application.press('Control+a');
  expect(await copy(application.page)).toBe(['D', 'E', '\tF G', 'H', 'one line'].join(lineBreak));
});

test('the mouse places the cursor and selects', async ({ startWithNote }) => {
  const application = await startWithNote('First words\nSecond\nThird\n');
  await application.nodes.nth(1).click();
  await expect(application.activeNode).toHaveText('Second');

  await application.nodes.nth(0).dblclick({ position: { x: 5, y: 10 } });
  expect(await copy(application.page)).toBe('First');
  await application.nodes.nth(2).click({ modifiers: ['Shift'] });
  expect(await copy(application.page)).toBe(['First words', 'Second', 'Third'].join(lineBreak));
});
