import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { expect } from '@playwright/test';

export const bookId = 'book0001';

/** A note for a test library. Its file has the text, or does not exist when there is none. */
export interface TestNote {
  id: string;
  name: string;
  text?: string;
  children?: TestNote[];
}

/** Writes a library with one book, as another program could have done it. */
export async function writeLibrary(
  libraryPath: string,
  notes: readonly TestNote[],
  bookName = 'Work',
): Promise<void> {
  const dataFolderPath = path.join(libraryPath, bookId, 'data');
  await fs.mkdir(dataFolderPath, { recursive: true });

  const storeNote = async ({ id, name, text, children = [] }: TestNote): Promise<object> => {
    if (text !== undefined) {
      await fs.writeFile(path.join(dataFolderPath, `${id}.txt`), text);
    }

    return children.length === 0
      ? { id, name }
      : { id, name, children: await Promise.all(children.map(storeNote)) };
  };

  const book = {
    formatVersion: 1,
    name: bookName,
    notes: await Promise.all(notes.map(storeNote)),
  };
  await fs.writeFile(path.join(libraryPath, bookId, 'book.json'), JSON.stringify(book, null, 2));
}

export function getNotePath(libraryPath: string, noteId: string): string {
  return path.join(libraryPath, bookId, 'data', `${noteId}.txt`);
}

export async function readNote(libraryPath: string, noteId: string): Promise<string> {
  return fs.readFile(getNotePath(libraryPath, noteId), 'utf8');
}

/** The files of all notes in the library, for notes with ids that are not known. */
export async function readAllNotes(libraryPath: string): Promise<string[]> {
  const fileNames = await fs.readdir(libraryPath, { recursive: true });

  return Promise.all(
    fileNames
      .filter((fileName) => fileName.endsWith('.txt'))
      .map((fileName) => fs.readFile(path.join(libraryPath, fileName), 'utf8')),
  );
}

/**
 * Waits until the library has a commit. The application may still be creating the repository, and git
 * fails until then. `expect.poll` would not try again after an error.
 */
export async function waitForCommit(
  folderPath: string,
  environment: NodeJS.ProcessEnv,
): Promise<void> {
  await expect(() => {
    expect(runGit(folderPath, environment, 'rev-list', '--all')).not.toBe('');
  }).toPass();
}

export function runGit(
  folderPath: string,
  environment: NodeJS.ProcessEnv,
  ...gitArguments: string[]
): string {
  return execFileSync('git', gitArguments, {
    cwd: folderPath,
    env: environment,
    encoding: 'utf8',
  });
}
