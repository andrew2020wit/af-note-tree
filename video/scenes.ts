import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import type { Locator } from '@playwright/test';

import { expect, TestApplication, TestFolders } from '../e2e/application.ts';
import {
  createPaperPicture,
  travelBookId,
  tripNoteId,
  typedNote,
  writeDemoLibrary,
} from './demo-library.ts';
import type { VideoTexts } from './texts.ts';
import type { Point, VideoRecorder } from './video-recorder.ts';

/** The name of the folder is visible in the application. */
const libraryFolderName = 'My notes';

/**
 * The same for both parts. The marker would show the keyboard of whoever records the video, and it
 * appears after a real pause, not after a pause of the video. The scenario does not have suggested words.
 */
const settings = {
  appearance: 'light',
  isLanguageMarkerEnabled: false,
  isWordCompletionEnabled: false,
} as const;

/** An empty library: the first note is written from the beginning. */
export async function recordFirstSteps(
  videoRecorder: VideoRecorder,
  { captions, mouse }: VideoTexts,
): Promise<void> {
  await runApplication(
    async (testFolders, libraryPath) => {
      await fs.mkdir(libraryPath);
      await testFolders.writeSettings(settings);
    },
    async (application, _testFolders, libraryPath) => {
      const { page } = application;
      await videoRecorder.attach(application);
      await application.answerOpenDialog(libraryPath);

      await videoRecorder.showCaption(captions.chooseLibrary, 3);
      await videoRecorder.click(
        page.getByRole('button', { name: 'Choose a folder…' }),
        mouse.click,
      );
      await expect(application.tree).toBeVisible();

      await videoRecorder.showCaption(captions.createBook, 2);
      await videoRecorder.click(
        page.getByRole('main').getByRole('button', { name: 'New book' }),
        mouse.click,
      );
      await expect(application.nameInput).toBeFocused();
      await videoRecorder.hideCursor();
      await videoRecorder.type(typedNote.bookName);
      await videoRecorder.press('Enter', 'Enter');

      await videoRecorder.showCaption(captions.createNote);
      await videoRecorder.press('Control+n', 'Ctrl + N');
      await expect(application.nameInput).toBeFocused();
      await videoRecorder.type(typedNote.noteName);
      await videoRecorder.press('Enter', 'Enter');
      await expect(application.activeNode).toBeFocused();

      await videoRecorder.showCaption(captions.typeLines);
      await videoRecorder.type(typedNote.firstLine);
      await videoRecorder.press('Enter', 'Enter');

      await videoRecorder.showCaption(captions.nestLines);
      await videoRecorder.press('Tab', 'Tab');

      for (const nestedLine of typedNote.nestedLines) {
        await videoRecorder.type(nestedLine);
        await videoRecorder.press('Enter', 'Enter', 0.5);
      }

      await videoRecorder.showCaption(captions.raiseLine);
      await videoRecorder.press('Shift+Tab', 'Shift + Tab');
      await videoRecorder.type(typedNote.secondLine);
      await videoRecorder.press('Enter', 'Enter', 0.5);
      await videoRecorder.press('Tab', 'Tab', 0.5);
      await videoRecorder.type(typedNote.lastLine);
      await application.expectNodes(
        typedNote.firstLine,
        ...typedNote.nestedLines,
        typedNote.secondLine,
        typedNote.lastLine,
      );

      await videoRecorder.showCaption(captions.selectLine);
      const movedLine = typedNote.nestedLines.at(-1)!;
      const movedNode = application.nodes.filter({ hasText: movedLine });
      const places = [
        await getTextStart(application.nodes.filter({ hasText: typedNote.nestedLines[1]! })),
        await getTextStart(application.nodes.filter({ hasText: typedNote.nestedLines[0]! })),
      ];
      const pressedPlace = await getTextStart(movedNode);
      pressedPlace.x += 60;
      await videoRecorder.click(pressedPlace, mouse.click);
      await videoRecorder.press('Shift+ArrowDown', 'Shift + ↓');
      await videoRecorder.press('Shift+ArrowUp', 'Shift + ↑');

      await videoRecorder.showCaption(captions.dragLine);
      await videoRecorder.drag(pressedPlace, places, mouse.drag);
      const movedOrder = [
        typedNote.firstLine,
        movedLine,
        ...typedNote.nestedLines.slice(0, -1),
        typedNote.secondLine,
        typedNote.lastLine,
      ];
      await application.expectNodes(...movedOrder);

      await videoRecorder.showCaption(captions.undo);
      await videoRecorder.hideCursor();
      await videoRecorder.press('Control+z', 'Ctrl + Z', 1.3);
      await videoRecorder.press('Control+y', 'Ctrl + Y', 1.3);
      await application.expectNodes(...movedOrder);
      videoRecorder.endCaption();
    },
  );
}

/** A library with several books, for everything that needs many notes. */
export async function recordFilledLibrary(
  videoRecorder: VideoRecorder,
  texts: VideoTexts,
): Promise<void> {
  await runApplication(
    async (testFolders, libraryPath) => {
      await writeDemoLibrary(libraryPath);
      await testFolders.writeSettings({ ...settings, libraryPath });
      await testFolders.writeLocalState({
        lastOpenedNote: { bookId: travelBookId, noteId: tripNoteId },
        expandedItemKeys: [travelBookId],
      });
    },
    async (application, testFolders) => {
      // Nothing may be marked as unsaved before the part about saving.
      await application.press('Control+s');
      await expectEverythingSaved(application);
      await videoRecorder.attach(application);

      await recordNotesAndFocusMode(videoRecorder, application, texts);
      await recordTabsAndSearch(videoRecorder, application, texts);
      await recordSaving(videoRecorder, application, texts);
      await recordSettings(videoRecorder, application, testFolders, texts);
    },
  );
}

async function recordNotesAndFocusMode(
  videoRecorder: VideoRecorder,
  application: TestApplication,
  { captions, mouse }: VideoTexts,
): Promise<void> {
  await videoRecorder.showCaption(captions.filledLibrary);
  await videoRecorder.click(getToggle(application, 'Cooking'), mouse.click);

  await videoRecorder.showCaption(captions.nestedNotes);
  await videoRecorder.click(getToggle(application, 'Recipes'), mouse.click);
  await videoRecorder.click(application.item('Tomato soup'), mouse.click, { seconds: 1.5 });

  await videoRecorder.showCaption(captions.longNote, 0.8);
  await videoRecorder.click(application.item('Trip to Lisbon'), mouse.click);
  await videoRecorder.click(getNode(application, 'Near the river'), mouse.click);

  await videoRecorder.showCaption(captions.focusMode);
  await videoRecorder.hideCursor();
  await videoRecorder.press('F8', 'F8', 2);

  await videoRecorder.showCaption(captions.focusModeMove);
  await videoRecorder.press('Alt+ArrowLeft', 'Alt + ←', 1);
  await videoRecorder.press('Alt+ArrowLeft', 'Alt + ←', 1);
  await videoRecorder.press('Alt+ArrowDown', 'Alt + ↓', 1.3);
  await videoRecorder.press('Alt+ArrowRight', 'Alt + →', 1.3);
  await videoRecorder.press('Alt+ArrowDown', 'Alt + ↓', 1.3);

  await videoRecorder.showCaption(captions.focusModeOff, 0.8);
  await videoRecorder.press('F8', 'F8', 1.5);
}

async function recordTabsAndSearch(
  videoRecorder: VideoRecorder,
  application: TestApplication,
  { captions, mouse }: VideoTexts,
): Promise<void> {
  const controlClick = { isControlPressed: true, seconds: 1.2 };
  await videoRecorder.showCaption(captions.openTabs);
  await videoRecorder.click(application.item('Useful phrases'), mouse.controlClick, controlClick);
  await videoRecorder.click(application.item('Shopping list'), mouse.controlClick, controlClick);
  await expect(application.tabs).toHaveCount(3);

  await videoRecorder.showCaption(captions.switchTabs);
  await videoRecorder.hideCursor();
  await videoRecorder.press('Control+Tab', 'Ctrl + Tab', 1.4);
  await videoRecorder.press('Control+Tab', 'Ctrl + Tab', 1.4);

  await videoRecorder.showCaption(captions.search);
  await videoRecorder.press('Control+f', 'Ctrl + F');
  await videoRecorder.type('olive oil');
  await expect(application.page.getByText('Olive oil, 3 spoons')).toBeVisible();
  await videoRecorder.hold(1.5);

  await videoRecorder.showCaption(captions.searchResult);
  await videoRecorder.press('ArrowDown', '↓', 0.8);
  await videoRecorder.press('Enter', 'Enter', 2);
  await expect(application.activeNode).toBeFocused();
}

async function recordSaving(
  videoRecorder: VideoRecorder,
  application: TestApplication,
  { captions }: VideoTexts,
): Promise<void> {
  await videoRecorder.showCaption(captions.autosave, 0.8);
  await videoRecorder.press('End', 'End', 0.4);
  await videoRecorder.press('Enter', 'Enter', 0.4);
  await videoRecorder.type('Sea salt');
  await videoRecorder.hold(1.5);

  await videoRecorder.showCaption(captions.fullSave);
  await application.press('Control+s');
  await expectEverythingSaved(application);
  await videoRecorder.showPressedKey('Ctrl + S', 2);

  await videoRecorder.showCaption(captions.plainFiles);
}

async function recordSettings(
  videoRecorder: VideoRecorder,
  application: TestApplication,
  testFolders: TestFolders,
  { captions, mouse }: VideoTexts,
): Promise<void> {
  const { page } = application;
  await videoRecorder.showCaption(captions.settings);
  await videoRecorder.press('Control+,', 'Ctrl + ,', 1);
  const increaseSize = page
    .locator('app-number-field')
    .filter({ has: page.locator('#font-size') })
    // Hidden from screen readers, so it cannot be found by its role.
    .locator('button')
    .last();

  for (let i = 0; i < 3; i += 1) {
    await videoRecorder.click(increaseSize, mouse.click, { seconds: 0.5 });
  }

  await videoRecorder.showCaption(captions.picture);
  const picturePath = path.join(testFolders.rootPath, 'Paper.png');
  await fs.writeFile(picturePath, createPaperPicture());
  await application.answerOpenDialog(picturePath);
  await videoRecorder.click(page.getByRole('button', { name: /^Picture: / }), mouse.click, {
    seconds: 0.2,
  });
  await expect(page.getByRole('button', { name: 'Picture: Paper.png' })).toBeVisible();
  await videoRecorder.hold(2);

  await videoRecorder.showCaption(captions.darkAppearance);
  await videoRecorder.click(page.getByText('Dark', { exact: true }), mouse.click, { seconds: 2 });

  await videoRecorder.showCaption(captions.closeSettings, 0.8);
  await videoRecorder.hideCursor();
  await videoRecorder.press('Escape', 'Esc', 1.5);
  await expect(application.tree).toBeVisible();
  videoRecorder.endCaption();
}

/** Runs the application with its own folders, which are removed afterwards. */
async function runApplication(
  prepare: (testFolders: TestFolders, libraryPath: string) => Promise<void>,
  record: (
    application: TestApplication,
    testFolders: TestFolders,
    libraryPath: string,
  ) => Promise<void>,
): Promise<void> {
  const testFolders = await TestFolders.create();

  try {
    const libraryPath = path.join(testFolders.rootPath, libraryFolderName);
    await prepare(testFolders, libraryPath);
    const application = await TestApplication.start(testFolders);

    try {
      await record(application, testFolders, libraryPath);
    } finally {
      await application.stop();
    }
  } finally {
    await fs.rm(testFolders.rootPath, { recursive: true, force: true, maxRetries: 10 });
  }
}

async function expectEverythingSaved({ page }: TestApplication): Promise<void> {
  await expect(page.getByRole('button', { name: 'Save everything', exact: true })).toHaveAttribute(
    'aria-busy',
    'false',
  );
}

function getToggle(application: TestApplication, name: string): Locator {
  return application.item(name).locator('[data-toggle]');
}

function getNode(application: TestApplication, text: string): Locator {
  return application.nodes.filter({ hasText: text });
}

/** The middle of the left edge of the first letter. */
async function getTextStart(node: Locator): Promise<Point> {
  return node.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const { left, top, bottom } = range.getClientRects()[0]!;

    return { x: left, y: (top + bottom) / 2 };
  });
}
