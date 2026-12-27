import * as path from 'node:path';

import { OperationQueue } from '../../shared/operation-queue';
import { readFileIfExists, writeFileAtomically } from '../library/file-system';

/**
 * One JSON file with the current content in memory. A file that is missing or damaged never
 * prevents startup: the content then has its defaults.
 */
export class JsonFileStore<Content extends object> {
  private readonly operationQueue = new OperationQueue();
  private readonly filePath: string;
  private readonly parseContent: (value: unknown) => Content;
  private currentContent: Content;
  private writtenText: string | null = null;
  private currentWrittenContent: Content | null = null;
  private currentDamagedFilePath: string | null = null;

  /** `parseContent` accepts any value and replaces invalid parts with defaults. */
  constructor(filePath: string, parseContent: (value: unknown) => Content) {
    this.filePath = filePath;
    this.parseContent = parseContent;
    this.currentContent = parseContent(undefined);
  }

  get content(): Content {
    return this.currentContent;
  }

  /**
   * What is in the file. It differs from the content after a failed write. `null` when it is not
   * known: the file is missing, damaged or cannot be read.
   */
  get writtenContent(): Content | null {
    return this.currentWrittenContent;
  }

  /** Copy of the file, when it was damaged on loading. */
  get damagedFilePath(): string | null {
    return this.currentDamagedFilePath;
  }

  async load(): Promise<void> {
    let text: string | null = null;

    try {
      const buffer = await readFileIfExists(this.filePath);

      if (!buffer) {
        return;
      }

      text = new TextDecoder().decode(buffer);
      this.currentContent = this.parseContent(JSON.parse(text));
      this.writtenText = text;
      this.currentWrittenContent = this.currentContent;
    } catch (error) {
      console.error(`Could not read ${this.filePath}`, error);
      await this.keepDamagedFile(text);
    }
  }

  /**
   * The content in memory changes at once, even if writing fails later. Then the promise is
   * rejected.
   */
  async change(changes: Partial<Content>): Promise<Content> {
    this.currentContent = this.parseContent({ ...this.currentContent, ...changes });
    await this.operationQueue.run(() => this.writeContent());

    return this.currentContent;
  }

  /** Resolves when all changes made so far are written or have failed. */
  async waitForPendingOperations(): Promise<void> {
    await this.operationQueue.run(() => Promise.resolve());
  }

  /** Several quick changes are written once, because the latest content is always written. */
  private async writeContent(): Promise<void> {
    const content = this.currentContent;
    const text = `${JSON.stringify(content, null, 2)}\n`;

    if (text !== this.writtenText) {
      await writeFileAtomically(this.filePath, text);
      this.writtenText = text;
      this.currentWrittenContent = content;
    }
  }

  /** The next change replaces the damaged file, but the user may want to repair it. */
  private async keepDamagedFile(text: string | null): Promise<void> {
    if (text === null) {
      return;
    }

    const { dir, name, ext } = path.parse(this.filePath);
    const damagedFilePath = path.join(dir, `${name}.damaged${ext}`);

    try {
      await writeFileAtomically(damagedFilePath, text);
      this.currentDamagedFilePath = damagedFilePath;
    } catch (error) {
      console.error(`Could not write ${damagedFilePath}`, error);
    }
  }
}
