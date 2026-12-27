import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import type { CDPSession, Locator } from '@playwright/test';

import type { TestApplication } from '../e2e/application.ts';
import type { Caption, TitleCard } from './texts.ts';
import {
  applicationHeight,
  framesPerSecond,
  type ShownText,
  type TimedText,
  type Timeline,
  videoSize,
} from './timeline.ts';

export interface Point {
  x: number;
  y: number;
}

/** Makes the text of the application readable when the video is shown small. */
const pageScale = 16 / 9;
const pageSize = { width: videoSize.width / pageScale, height: applicationHeight / pageScale };

const cardFileName = 'card.png';
const cursorId = 'video-cursor';
const keySeconds = 1.3;

/**
 * Makes the video out of screenshots. The time of the video is counted in frames and does not depend
 * on how long the application and the screenshots really take, so every recording is equally smooth.
 */
export class VideoRecorder {
  readonly timeline: Timeline = { frames: [], texts: [] };
  private readonly framesPath: string;
  /** Starts the names of the files, so several parts can be recorded into one folder. */
  private readonly partName: string;
  private application: TestApplication | null = null;
  private session: CDPSession | null = null;
  private frameTotal = 0;
  private screenshotCount = 0;
  private caption: TimedText<ShownText> | null = null;
  private captionMinimumEnd = 0;
  private key: TimedText<ShownText> | null = null;
  private cursor: Point = { x: pageSize.width * 0.62, y: pageSize.height * 0.8 };

  constructor(framesPath: string, partName: string) {
    this.framesPath = framesPath;
    this.partName = partName;
  }

  /** The window of the application may be anywhere: only its page is recorded, in its own size. */
  async attach(application: TestApplication): Promise<void> {
    const { electronApplication, page } = application;
    this.application = application;

    // The real mouse of the user must not change what is recorded.
    await electronApplication.evaluate(({ BrowserWindow }) => {
      const browserWindow = BrowserWindow.getAllWindows()[0]!;
      browserWindow.setIgnoreMouseEvents(true);
      browserWindow.blur();
    });
    // The application has no transitions then, so a screenshot never shows half of one.
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: null });
    this.session = await page.context().newCDPSession(page);
    await this.session.send('Emulation.setDeviceMetricsOverride', {
      ...pageSize,
      deviceScaleFactor: pageScale,
      mobile: false,
    });
    await this.addCursor();
  }

  /** Shows a full-screen title. Its picture is made during the assembly. */
  showCard({ title, lines }: TitleCard, seconds: number): void {
    this.endCaption();
    const startFrame = this.frameTotal;
    this.addFrame(cardFileName, seconds);
    this.timeline.texts.push({
      startFrame,
      endFrame: this.frameTotal,
      content: { kind: 'card', title, lines },
    });
  }

  /** Waits until the previous caption can be read, then gives time to begin with this one. */
  async showCaption(caption: Caption, leadSeconds = 1.3): Promise<void> {
    this.endCaption();
    this.caption = {
      startFrame: this.frameTotal,
      endFrame: this.frameTotal,
      content: { kind: 'caption', ...caption },
    };
    this.timeline.texts.push(this.caption);
    this.captionMinimumEnd = this.frameTotal + toFrames(1.4 + caption.text.length / 17);
    await this.hold(leadSeconds);
  }

  endCaption(): void {
    if (this.caption) {
      const missingFrames = this.captionMinimumEnd - this.frameTotal;

      if (missingFrames > 0) {
        this.timeline.frames.at(-1)!.frameCount += missingFrames;
        this.frameTotal += missingFrames;
      }

      this.caption.endFrame = this.frameTotal;
      this.caption = null;
    }

    this.endKey();
  }

  /** Records the present state of the application for this time. */
  async hold(seconds: number): Promise<void> {
    await this.waitForDrawing();
    const { data } = await this.session!.send('Page.captureScreenshot', {
      format: 'png',
      // Only the compression of the file is weaker.
      optimizeForSpeed: true,
    });
    this.screenshotCount += 1;
    const fileName = `${this.partName}-${String(this.screenshotCount).padStart(5, '0')}.png`;
    await fs.writeFile(path.join(this.framesPath, fileName), Buffer.from(data, 'base64'));
    this.addFrame(fileName, seconds);
  }

  async type(text: string): Promise<void> {
    this.endKey();

    for (const [i, character] of [...text].entries()) {
      await this.application!.type(character);
      // A person types unevenly.
      await this.hold([3, 2, 3, 2, 2][i % 5]! / framesPerSecond);
    }

    await this.hold(0.35);
  }

  async press(key: string, label: string, seconds = 0.8): Promise<void> {
    await this.application!.press(key);
    await this.showPressedKey(label, seconds);
  }

  /** For a key whose result has to be waited for before it is recorded. */
  async showPressedKey(label: string, seconds: number): Promise<void> {
    this.showKey(label);
    await this.hold(seconds);
  }

  async moveCursorTo(target: Locator | Point): Promise<void> {
    const from = this.cursor;
    const to = 'x' in target ? target : await getCenter(target);
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const stepCount = Math.round(10 + Math.min(distance / 40, 14));

    for (let i = 1; i <= stepCount; i += 1) {
      const progress = i / stepCount;
      const part = progress * progress * (3 - 2 * progress);
      await this.placeCursor({
        x: from.x + (to.x - from.x) * part,
        y: from.y + (to.y - from.y) * part,
      });
      await this.hold(1 / framesPerSecond);
    }
  }

  async click(
    target: Locator | Point,
    label: string,
    { seconds = 0.8, isControlPressed = false } = {},
  ): Promise<void> {
    await this.moveCursorTo(target);
    await this.hold(0.2);
    this.showKey(label);
    await this.setCursorPressed(true);
    await this.hold(0.15);
    const { keyboard } = this.application!.page;

    if (isControlPressed) {
      await keyboard.down('Control');
      await this.clickAtCursor();
      await keyboard.up('Control');
    } else {
      await this.clickAtCursor();
    }

    await this.setCursorPressed(false);
    await this.hold(seconds);
  }

  async drag(from: Point, places: readonly Point[], label: string): Promise<void> {
    const { mouse } = this.application!.page;
    await this.moveCursorTo(from);
    await this.hold(0.3);
    this.showKey(label, 60);
    await mouse.down();
    await this.setCursorPressed(true);
    await this.hold(0.3);

    for (const place of places) {
      await this.moveCursorTo(place);
      await this.hold(0.7);
    }

    await mouse.up();
    await this.setCursorPressed(false);
    this.endKey();
    await this.hold(0.9);
  }

  /** The cursor would cover the text while nothing is done with the mouse. */
  async hideCursor(): Promise<void> {
    const { page } = this.application!;
    await page.evaluate((id) => {
      document.getElementById(id)!.style.opacity = '0';
    }, cursorId);
    // Otherwise the element under the hidden cursor stays highlighted.
    await page.mouse.move(pageSize.width - 40, pageSize.height - 10);
  }

  private addFrame(fileName: string, seconds: number): void {
    const frameCount = toFrames(seconds);
    this.timeline.frames.push({ fileName, frameCount });
    this.frameTotal += frameCount;
    const { key } = this;

    if (key && this.frameTotal >= key.endFrame) {
      this.key = null;
    }
  }

  private showKey(label: string, seconds = keySeconds): void {
    this.endKey();
    this.key = {
      startFrame: this.frameTotal,
      endFrame: this.frameTotal + toFrames(seconds),
      content: { kind: 'key', label },
    };
    this.timeline.texts.push(this.key);
  }

  private endKey(): void {
    if (this.key) {
      this.key.endFrame = Math.min(this.key.endFrame, this.frameTotal);
      this.key = null;
    }
  }

  private async clickAtCursor(): Promise<void> {
    await this.application!.page.mouse.click(this.cursor.x, this.cursor.y);
  }

  private async waitForDrawing(): Promise<void> {
    await this.application!.page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );
  }

  private async placeCursor(point: Point): Promise<void> {
    const { page } = this.application!;
    this.cursor = point;
    await page.mouse.move(point.x, point.y);
    await page.evaluate(
      ({ id, x, y }) => {
        const { style } = document.getElementById(id)!;
        style.opacity = '1';
        style.translate = `${x}px ${y}px`;
      },
      { id: cursorId, ...point },
    );
  }

  private async setCursorPressed(isPressed: boolean): Promise<void> {
    await this.application!.page.evaluate(
      ({ id, opacity }) => {
        const circle = document.getElementById(id)!.querySelector('circle')!;
        circle.style.opacity = opacity;
      },
      { id: cursorId, opacity: isPressed ? '1' : '0' },
    );
  }

  /** Screenshots have no mouse cursor. This picture is the only thing added to the page. */
  private async addCursor(): Promise<void> {
    await this.application!.page.evaluate((id) => {
      const namespace = 'http://www.w3.org/2000/svg';
      const picture = document.createElementNS(namespace, 'svg');
      picture.id = id;
      picture.setAttribute('viewBox', '-20 -20 48 48');
      Object.assign(picture.style, {
        position: 'fixed',
        left: '-20px',
        top: '-20px',
        width: '48px',
        height: '48px',
        zIndex: '2147483647',
        pointerEvents: 'none',
        opacity: '0',
      });

      const circle = document.createElementNS(namespace, 'circle');
      circle.setAttribute('r', '15');
      Object.assign(circle.style, { fill: 'rgb(240 150 30 / 45%)', opacity: '0' });

      const arrow = document.createElementNS(namespace, 'path');
      arrow.setAttribute('d', 'M0 0V17.5L4.2 13.6L6.9 19.8L9.8 18.5L7.1 12.5H12.6Z');
      Object.assign(arrow.style, { fill: '#111', stroke: '#fff', strokeWidth: '1.3' });

      picture.append(circle, arrow);
      document.documentElement.append(picture);
    }, cursorId);
  }
}

async function getCenter(locator: Locator): Promise<Point> {
  const box = await locator.boundingBox();

  if (!box) {
    throw new Error(`Not visible: ${locator.toString()}`);
  }

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function toFrames(seconds: number): number {
  return Math.max(1, Math.round(seconds * framesPerSecond));
}
