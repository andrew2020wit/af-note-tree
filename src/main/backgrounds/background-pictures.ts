import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import {
  type CopyPictureResult,
  isPictureFileName,
  maximumPictureFileMegabytes,
  maximumPictureSide,
  type PictureProblem,
} from '../../shared/background-picture';
import { OperationQueue } from '../../shared/operation-queue';
import type { Settings } from '../../shared/settings';
import {
  listFolder,
  readFileIfExists,
  removeFile,
  removeTemporaryFiles,
  writeFileAtomically,
} from '../library/file-system';
import type { JsonFileStore } from '../settings/json-file-store';
import { type PictureDetails, type PictureFormat, readPictureDetails } from './picture-format';

const contentTypes: Record<PictureFormat, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

export interface PictureFile {
  content: Buffer;
  contentType: string;
}

/**
 * Copies of the pictures that the user has chosen for the background of notes. A copy is made
 * before the settings refer to it, and is removed after they do not. So an interrupted change
 * leaves an extra file at most, which is removed on the next start.
 */
export class BackgroundPictures {
  private readonly operationQueue = new OperationQueue();
  private readonly folderPath: string;
  private readonly settingsStore: JsonFileStore<Settings>;
  /** The settings do not refer to it yet. */
  private lastCopiedFileName: string | null = null;

  constructor(folderPath: string, settingsStore: JsonFileStore<Settings>) {
    this.folderPath = folderPath;
    this.settingsStore = settingsStore;
  }

  copy(sourcePath: string): Promise<CopyPictureResult> {
    return this.operationQueue.run(async () => {
      const maximumSize = maximumPictureFileMegabytes * 1024 * 1024;

      if ((await fs.stat(sourcePath)).size > maximumSize) {
        return { status: 'rejected', problem: { reason: 'fileTooLarge' } };
      }

      const content = await fs.readFile(sourcePath);
      const details = readPictureDetails(content);

      if (!details) {
        return { status: 'rejected', problem: { reason: 'unsupported' } };
      }

      const problem = findProblem(details);

      if (problem) {
        return { status: 'rejected', problem };
      }

      const fileName = createFileName(content, details.format);
      await fs.mkdir(this.folderPath, { recursive: true });
      await writeFileAtomically(path.join(this.folderPath, fileName), content);
      this.lastCopiedFileName = fileName;

      return {
        status: 'copied',
        picture: { fileName, originalName: path.basename(sourcePath) },
      };
    });
  }

  /** Returns null when there is no such copy, or when its content has changed. */
  async read(fileName: string): Promise<PictureFile | null> {
    if (!isPictureFileName(fileName)) {
      return null;
    }

    const content = await readFileIfExists(path.join(this.folderPath, fileName));
    const format = path.extname(fileName).slice(1) as PictureFormat;

    return content && createFileName(content, format) === fileName
      ? { content, contentType: contentTypes[format] }
      : null;
  }

  /**
   * Removes copies that neither the current settings nor the ones on disk refer to. Nothing is
   * removed while it is not known what is on disk, for example when the file is damaged.
   */
  removeUnused(): Promise<void> {
    return this.operationQueue.run(async () => {
      const { content, writtenContent } = this.settingsStore;

      if (writtenContent === null) {
        return;
      }

      const usedFileNames = new Set(
        [content, writtenContent].flatMap(({ lightPicture, darkPicture }) => [
          lightPicture?.fileName,
          darkPicture?.fileName,
        ]),
      );

      if (this.lastCopiedFileName !== null && usedFileNames.has(this.lastCopiedFileName)) {
        this.lastCopiedFileName = null;
      }

      const unusedFileNames = (await listFolder(this.folderPath)).filter(
        (fileName) =>
          isPictureFileName(fileName) &&
          !usedFileNames.has(fileName) &&
          fileName !== this.lastCopiedFileName,
      );

      await removeTemporaryFiles(this.folderPath);

      for (const unusedFileName of unusedFileNames) {
        await removeFile(path.join(this.folderPath, unusedFileName));
      }
    });
  }
}

function findProblem({
  width,
  height,
  isAnimated,
  isComplete,
}: PictureDetails): PictureProblem | null {
  if (!isComplete) {
    return { reason: 'damaged' };
  }

  if (isAnimated) {
    return { reason: 'animated' };
  }

  return Math.max(width, height) > maximumPictureSide
    ? { reason: 'tooManyPixels', width, height }
    : null;
}

function createFileName(content: Buffer, format: PictureFormat): string {
  const hash = createHash('sha256').update(content).digest('hex');

  return `${hash.slice(0, 32)}.${format}`;
}
