import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTemporaryFolder, writeFiles } from '../library/testing/temporary-folder';
import { prepareUserDataFolder } from './user-data-folder';

describe('prepareUserDataFolder', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates nothing when there is no folder yet', async () => {
    const appDataPath = await createTemporaryFolder();

    expect(prepareUserDataFolder(appDataPath, false)).toBe(path.join(appDataPath, 'af-note-tree'));
    expect(await fs.readdir(appDataPath)).toEqual([]);
  });

  it('renames the folder of earlier versions with everything in it', async () => {
    const appDataPath = await createTemporaryFolder();
    await writeFiles(appDataPath, {
      'AF Note Tree/settings.json': 'settings',
      'AF Note Tree/backgrounds/picture.png': 'picture',
      'AF Note Tree Development/settings.json': 'development',
    });

    const folderPath = prepareUserDataFolder(appDataPath, false);

    expect(await fs.readFile(path.join(folderPath, 'settings.json'), 'utf8')).toBe('settings');
    expect(await fs.readFile(path.join(folderPath, 'backgrounds/picture.png'), 'utf8')).toBe(
      'picture',
    );
    expect((await fs.readdir(appDataPath)).sort()).toEqual([
      'AF Note Tree Development',
      'af-note-tree',
    ]);
  });

  it('keeps development apart', async () => {
    const appDataPath = await createTemporaryFolder();
    await writeFiles(appDataPath, {
      'AF Note Tree/settings.json': 'settings',
      'AF Note Tree Development/settings.json': 'development',
    });

    prepareUserDataFolder(appDataPath, true);

    expect((await fs.readdir(appDataPath)).sort()).toEqual([
      'AF Note Tree',
      'af-note-tree-development',
    ]);
  });

  it('never replaces the current folder', async () => {
    const appDataPath = await createTemporaryFolder();
    await writeFiles(appDataPath, {
      'AF Note Tree/settings.json': 'previous',
      'af-note-tree/settings.json': 'current',
    });

    const folderPath = prepareUserDataFolder(appDataPath, false);

    expect(await fs.readFile(path.join(folderPath, 'settings.json'), 'utf8')).toBe('current');
    expect(await fs.readFile(path.join(appDataPath, 'AF Note Tree/settings.json'), 'utf8')).toBe(
      'previous',
    );
  });
});
