import { expect, test } from './application.ts';
import { bookId, writeLibrary } from './library-files.ts';

test('the search opens a note at the found node', async ({ testFolders, startApplication }) => {
  await writeLibrary(testFolders.libraryPath, [
    { id: 'aaaaaaaa', name: 'First', text: 'One\n' },
    {
      id: 'bbbbbbbb',
      name: 'Second',
      text: 'Two\n',
      children: [{ id: 'cccccccc', name: 'Nested', text: 'Parent\n\tSome ДЕРЕВО here\n' }],
    },
  ]);
  await testFolders.writeSettings({ libraryPath: testFolders.libraryPath });
  await testFolders.writeLocalState({ lastOpenedNote: { bookId, noteId: 'aaaaaaaa' } });
  const application = await startApplication();
  await expect(application.activeNode).toBeFocused();
  // Text that is not on disk yet is found too.
  await application.type(' дерево');
  await application.press('Control+f');
  const queryInput = application.page.getByRole('combobox', { name: 'Search in all notes' });
  // Without waiting: no letter may get into the note.
  await application.type('дерево');
  await expect(application.page.getByRole('option')).toHaveCount(2);
  await application.press('ArrowDown', 'Enter');

  await expect(application.item('Nested')).toHaveAttribute('aria-selected', 'true');
  await expect(application.activeNode).toBeFocused();
  await expect
    .poll(() => application.page.evaluate(() => document.getSelection()?.toString()))
    .toBe('ДЕРЕВО');

  // A click outside closes the search, and the same key opens it again at once.
  await application.press('Control+f');
  await expect(queryInput).toBeFocused();
  await application.page.mouse.click(1, 1);
  await application.press('Control+f');
  await expect(queryInput).toBeFocused();
  await application.press('Escape');
  await expect(queryInput).toBeHidden();
  await expect(application.activeNode).toBeFocused();
});

test('focus mode shows only nodes around the active one and keeps its place', async ({
  testFolders,
  startWithNote,
  startApplication,
}) => {
  const application = await startWithNote('A\n\tA1\n\t\tA2\n\tA3\nB\n\tB1\n\t\tB2\nC\n');
  const getTop = async (): Promise<number> => (await application.activeNode.boundingBox())!.y;
  await application.press('F8');
  await application.expectNodes('A', 'A1', 'A3', 'B', 'C');
  await expect(application.page.getByRole('button', { name: 'Focus mode' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  const previousTop = (await application.nodes.nth(3).boundingBox())!.y;
  await application.nodes.nth(3).click();
  await application.expectNodes('A', 'B', 'B1', 'C');
  expect(Math.abs((await getTop()) - previousTop)).toBeLessThan(1);
  await application.close();
  expect((await testFolders.readSettings()).isFocusModeEnabled).toBe(true);

  const nextRun = await startApplication();
  await nextRun.expectNodes('A', 'B', 'B1', 'C');
  await nextRun.press('F8');
  await nextRun.expectNodes('A', 'A1', 'A2', 'A3', 'B', 'B1', 'B2', 'C');
});

test('every node has a marker, filled only when there are children', async ({ startWithNote }) => {
  const application = await startWithNote('Parent\n\tChild\nLast\n');
  await application.expectNodes('Parent', 'Child', 'Last');
  const markers = await application.page.locator('.node').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { width, height, backgroundColor, borderTopWidth, borderTopColor } = getComputedStyle(
        node,
        '::before',
      );

      return { width, height, backgroundColor, borderTopWidth, borderTopColor };
    }),
  );
  const [parentMarker, childMarker, lastMarker] = markers;

  expect(childMarker).toEqual({
    width: parentMarker!.width,
    height: parentMarker!.height,
    backgroundColor: 'rgba(0, 0, 0, 0)',
    // One pixel of the screen, which is less than `1px` when the system enlarges everything.
    borderTopWidth: expect.stringMatching(/[1-9]/),
    borderTopColor: parentMarker!.backgroundColor,
  });
  expect(lastMarker).toEqual(childMarker);
});

test('settings apply at once and stay after a restart', async ({
  testFolders,
  startWithNote,
  startApplication,
}) => {
  const application = await startWithNote('Parent\n\tChild\n');
  const { page } = application;
  const getStyle = (property: string): Promise<string> =>
    application.activeNode.evaluate(
      (element, name) => getComputedStyle(element).getPropertyValue(name),
      property,
    );
  await application.press('Control+,');
  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  await expect
    .poll(() => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches))
    .toBe(true);

  // The list comes from the system a moment after the panel is opened.
  const fontList = page.getByRole('combobox', { name: 'Font' });
  // Every system has its own fonts, so any of them will do. The first option is the default.
  const fontFamily = await fontList.locator('option:not([value=""])').last().getAttribute('value');
  await fontList.selectOption(fontFamily);
  await expect.poll(() => getStyle('font-family')).toContain(fontFamily);

  await page.getByRole('spinbutton', { name: 'Size' }).fill('22');
  await expect.poll(() => getStyle('font-size')).toBe('22px');
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('#ff8800');
  await expect.poll(() => getStyle('color')).toBe('rgb(255, 136, 0)');

  const cursorThickness = page.getByRole('spinbutton', { name: 'Cursor thickness' });
  await cursorThickness.fill('100');
  await cursorThickness.press('Tab');
  await expect(cursorThickness).toHaveValue('10');
  await page.getByRole('button', { name: 'Reset “Cursor thickness”' }).click();
  await expect(cursorThickness).toHaveValue('2');
  await application.press('Escape');
  await expect(application.activeNode).toBeFocused();
  await application.close();

  expect(await testFolders.readSettings()).toMatchObject({
    appearance: 'dark',
    fontFamily,
    fontSize: 22,
    cursorThickness: 2,
    darkColors: { text: '#ff8800', background: null, cursor: null },
  });

  const nextRun = await startApplication();
  await expect(nextRun.activeNode).toHaveCSS('font-size', '22px');
  await expect(nextRun.activeNode).toHaveCSS('color', 'rgb(255, 136, 0)');
});
