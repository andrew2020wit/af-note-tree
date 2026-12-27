import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defaultSettings, type Settings } from '../../shared/settings';
import { createTemporaryFolder, writeFiles } from '../library/testing/temporary-folder';
import { JsonFileStore } from './json-file-store';
import { parseSettings } from './settings-format';

async function loadStore(folderPath: string): Promise<JsonFileStore<Settings>> {
  const jsonFileStore = new JsonFileStore(path.join(folderPath, 'settings.json'), parseSettings);
  await jsonFileStore.load();

  return jsonFileStore;
}

async function readSettingsFile(folderPath: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(folderPath, 'settings.json'), 'utf8')) as unknown;
}

describe('JsonFileStore', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('has defaults and creates no file when there is none', async () => {
    const folderPath = await createTemporaryFolder();
    const jsonFileStore = await loadStore(folderPath);

    expect(jsonFileStore.content).toEqual(defaultSettings);
    expect(jsonFileStore.damagedFilePath).toBeNull();
    expect(jsonFileStore.writtenContent).toBeNull();
    expect(await fs.readdir(folderPath)).toEqual([]);
  });

  it('keeps changes between restarts', async () => {
    const folderPath = await createTemporaryFolder();
    const jsonFileStore = await loadStore(folderPath);
    const changedSettings = await jsonFileStore.change({ libraryPath: 'C:\\Notes' });

    expect(changedSettings).toEqual({ ...defaultSettings, libraryPath: 'C:\\Notes' });
    expect(jsonFileStore.writtenContent).toEqual(changedSettings);
    expect((await loadStore(folderPath)).writtenContent).toEqual(changedSettings);
    expect((await loadStore(folderPath)).content).toEqual(changedSettings);
    expect(await fs.readdir(folderPath)).toEqual(['settings.json']);
  });

  it('reads a file saved with a byte order mark', async () => {
    const folderPath = await createTemporaryFolder();
    await writeFiles(folderPath, { 'settings.json': '\uFEFF{ "fontSize": 20 }' });

    expect((await loadStore(folderPath)).content.fontSize).toBe(20);
  });

  it.each(['', '{ "fontSize": 20', '\0\0\0\0'])(
    'starts with defaults and keeps a copy of the damaged file %j',
    async (text) => {
      const folderPath = await createTemporaryFolder();
      await writeFiles(folderPath, { 'settings.json': text });
      const jsonFileStore = await loadStore(folderPath);
      const damagedFilePath = path.join(folderPath, 'settings.damaged.json');

      expect(jsonFileStore.content).toEqual(defaultSettings);
      expect(jsonFileStore.damagedFilePath).toBe(damagedFilePath);
      expect(jsonFileStore.writtenContent).toBeNull();

      await jsonFileStore.change({ fontSize: 18 });

      expect(await readSettingsFile(folderPath)).toMatchObject({ fontSize: 18 });
      expect(await fs.readFile(damagedFilePath, 'utf8')).toBe(text);
      expect((await loadStore(folderPath)).damagedFilePath).toBeNull();
    },
  );

  it('starts with defaults when the file cannot be read at all', async () => {
    const folderPath = await createTemporaryFolder();
    await fs.mkdir(path.join(folderPath, 'settings.json'));

    expect((await loadStore(folderPath)).content).toEqual(defaultSettings);
  });

  it('writes the latest content after quick changes', async () => {
    const folderPath = await createTemporaryFolder();
    const jsonFileStore = await loadStore(folderPath);

    for (let i = 10; i <= 30; i++) {
      void jsonFileStore.change({ fontSize: i });
    }

    await jsonFileStore.waitForPendingOperations();

    expect(await readSettingsFile(folderPath)).toMatchObject({ fontSize: 30 });
  });

  it('reports a failed write, keeps the change and writes it with the next one', async () => {
    const folderPath = await createTemporaryFolder();
    const settingsFolderPath = path.join(folderPath, 'data');
    const jsonFileStore = await loadStore(settingsFolderPath);

    await expect(jsonFileStore.change({ fontSize: 18 })).rejects.toThrow('ENOENT');
    expect(jsonFileStore.content.fontSize).toBe(18);
    expect(jsonFileStore.writtenContent).toBeNull();

    await fs.mkdir(settingsFolderPath);
    await jsonFileStore.change({ childIndent: 40 });

    expect(await readSettingsFile(settingsFolderPath)).toMatchObject({
      fontSize: 18,
      childIndent: 40,
    });
  });
});
