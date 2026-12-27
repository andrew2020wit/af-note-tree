import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { createIdentifier } from './identifiers';

const temporaryFileNamePattern = /^\..+\.[a-z0-9]{8}\.tmp$/;
const lockErrorCodes = new Set(['EACCES', 'EBUSY', 'EPERM']);
const lockRetryDelaysMilliseconds = [10, 20, 50, 100, 200, 400];

/**
 * Replaces the whole file. After a crash at any moment the file has either the old or the
 * new content. If the write fails, the old file stays as it was.
 */
export async function writeFileAtomically(
  filePath: string,
  content: string | Buffer,
): Promise<void> {
  const folderPath = path.dirname(filePath);
  const temporaryFilePath = path.join(
    folderPath,
    `.${path.basename(filePath)}.${createIdentifier()}.tmp`,
  );

  try {
    const fileHandle = await fs.open(temporaryFilePath, 'wx');

    try {
      await fileHandle.writeFile(content, 'utf8');
      await fileHandle.sync();
    } finally {
      await fileHandle.close();
    }

    await retryWhileLocked(() => fs.rename(temporaryFilePath, filePath));
  } catch (error) {
    // The write error matters more than a leftover file, which is removed on the next opening.
    await fs.rm(temporaryFilePath, { force: true }).catch(() => undefined);
    throw error;
  }

  await flushFolder(folderPath);
}

export async function removeFile(filePath: string): Promise<void> {
  await retryWhileLocked(() => fs.rm(filePath, { force: true }));
}

/** Antivirus software, indexing or git on Windows can hold a file for a moment. */
export async function retryWhileLocked<Result>(operation: () => Promise<Result>): Promise<Result> {
  for (const delayMilliseconds of lockRetryDelaysMilliseconds) {
    try {
      return await operation();
    } catch (error) {
      if (!lockErrorCodes.has(getErrorCode(error) ?? '')) {
        throw error;
      }
    }

    await delay(delayMilliseconds);
  }

  return operation();
}

/** Removes temporary files left in the folder by a crash. */
export async function removeTemporaryFiles(folderPath: string): Promise<void> {
  const fileNames = await listFolder(folderPath);

  await Promise.all(
    fileNames
      .filter((fileName) => temporaryFileNamePattern.test(fileName))
      .map((fileName) => removeFile(path.join(folderPath, fileName))),
  );
}

/** Returns null when the file does not exist. */
export async function readFileIfExists(filePath: string): Promise<Buffer | null> {
  try {
    return await retryWhileLocked(() => fs.readFile(filePath));
  } catch (error) {
    if (getErrorCode(error) === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

export async function isFolder(folderPath: string): Promise<boolean> {
  try {
    return (await fs.stat(folderPath)).isDirectory();
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(getErrorCode(error) ?? '')) {
      return false;
    }

    throw error;
  }
}

/** Names of files and folders, or an empty list when there is no such folder. */
export async function listFolder(folderPath: string): Promise<string[]> {
  try {
    return await fs.readdir(folderPath);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(getErrorCode(error) ?? '')) {
      return [];
    }

    throw error;
  }
}

/** Removes the folder only if it is empty. */
export async function removeEmptyFolder(folderPath: string): Promise<void> {
  try {
    await retryWhileLocked(() => fs.rmdir(folderPath));
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(getErrorCode(error) ?? '')) {
      throw error;
    }
  }
}

export function getErrorCode(error: unknown): string | undefined {
  return error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
}

/** Makes the rename itself durable. Windows does not support flushing a folder. */
async function flushFolder(folderPath: string): Promise<void> {
  if (process.platform === 'win32') {
    return;
  }

  const folderHandle = await fs.open(folderPath, 'r');

  try {
    await folderHandle.sync();
  } finally {
    await folderHandle.close();
  }
}
