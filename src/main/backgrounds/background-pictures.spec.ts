import * as fs from 'node:fs/promises';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type CopyPictureResult,
  maximumPictureFileMegabytes,
  maximumPictureSide,
} from '../../shared/background-picture';
import type { BackgroundPicture, Settings } from '../../shared/settings';
import { createTemporaryFolder, writeFiles } from '../library/testing/temporary-folder';
import { JsonFileStore } from '../settings/json-file-store';
import { parseSettings } from '../settings/settings-format';
import { BackgroundPictures } from './background-pictures';
import { createPng, createPngChunk, createPngStart, smallPictures } from './testing/test-pictures';

const firstPng = createPng(4, 4, () => [255, 0, 0, 128]);
const secondPng = createPng(4, 4, () => [0, 0, 255, 128]);

describe('BackgroundPictures', () => {
  let rootPath: string;
  let userDataPath: string;
  let folderPath: string;
  let settingsStore: JsonFileStore<Settings>;
  let backgroundPictures: BackgroundPictures;

  /** Like a start of the application with the files that are on disk. */
  async function restart(): Promise<void> {
    settingsStore = new JsonFileStore(path.join(userDataPath, 'settings.json'), parseSettings);
    await settingsStore.load();
    backgroundPictures = new BackgroundPictures(folderPath, settingsStore);
  }

  async function copy(content: Buffer, name = 'Paper.png'): Promise<CopyPictureResult> {
    await writeFiles(rootPath, { [name]: content });

    return backgroundPictures.copy(path.join(rootPath, name));
  }

  async function copyForSettings(content: Buffer, name?: string): Promise<BackgroundPicture> {
    const result = await copy(content, name);

    if (result.status !== 'copied') {
      throw new Error('The picture was rejected');
    }

    return { ...result.picture, averageColor: '#ff000080' };
  }

  async function listCopies(): Promise<string[]> {
    return (await fs.readdir(folderPath)).sort();
  }

  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    rootPath = await createTemporaryFolder();
    userDataPath = path.join(rootPath, 'user-data');
    folderPath = path.join(userDataPath, 'backgrounds');
    await fs.mkdir(userDataPath);
    await restart();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('copies a picture under a name of its own', async () => {
    const { fileName, originalName } = await copyForSettings(firstPng, 'Папір 1.png');
    expect(originalName).toBe('Папір 1.png');
    expect(fileName).toMatch(/^[0-9a-f]{32}\.png$/);
    expect(await listCopies()).toEqual([fileName]);

    await fs.rm(path.join(rootPath, 'Папір 1.png'));
    expect(await backgroundPictures.read(fileName)).toEqual({
      content: firstPng,
      contentType: 'image/png',
    });
  });

  it('keeps pictures with equal names apart, and equal pictures together', async () => {
    const first = await copyForSettings(firstPng);
    const second = await copyForSettings(secondPng);
    const third = await copyForSettings(firstPng, 'other.png');

    expect(second.fileName).not.toBe(first.fileName);
    expect(third.fileName).toBe(first.fileName);
    expect(await listCopies()).toHaveLength(2);
  });

  it('finds the type by the content, not by the name', async () => {
    const { fileName } = await copyForSettings(smallPictures.jpeg, 'photo.png');

    expect(fileName).toMatch(/\.jpg$/);
    expect((await backgroundPictures.read(fileName))?.contentType).toBe('image/jpeg');
  });

  it('rejects what cannot be a background', async () => {
    const hugePng = Buffer.concat([
      createPngStart(maximumPictureSide + 1, 10),
      createPngChunk('IEND'),
    ]);
    const animatedPng = Buffer.concat([
      createPngStart(10, 10),
      createPngChunk('acTL'),
      createPngChunk('IEND'),
    ]);
    const heavyFile = Buffer.alloc(maximumPictureFileMegabytes * 1024 * 1024 + 1);

    expect(await copy(Buffer.from('text'))).toEqual({
      status: 'rejected',
      problem: { reason: 'unsupported' },
    });
    expect(await copy(firstPng.subarray(0, -4))).toEqual({
      status: 'rejected',
      problem: { reason: 'damaged' },
    });
    expect(await copy(animatedPng)).toEqual({
      status: 'rejected',
      problem: { reason: 'animated' },
    });
    expect(await copy(hugePng)).toEqual({
      status: 'rejected',
      problem: { reason: 'tooManyPixels', width: maximumPictureSide + 1, height: 10 },
    });
    expect(await copy(heavyFile)).toEqual({
      status: 'rejected',
      problem: { reason: 'fileTooLarge' },
    });
    await expect(fs.readdir(folderPath)).rejects.toThrow('ENOENT');
  });

  it('reports a failed copy, changes nothing and works again later', async () => {
    const lightPicture = await copyForSettings(firstPng);
    await settingsStore.change({ lightPicture });

    await expect(backgroundPictures.copy(path.join(rootPath, 'missing.png'))).rejects.toThrow(
      'ENOENT',
    );

    // A file in place of the folder makes every write fail.
    await fs.rename(folderPath, `${folderPath}.moved`);
    await fs.writeFile(folderPath, '');
    await expect(copy(secondPng)).rejects.toThrow();
    await fs.rm(folderPath);
    await fs.rename(`${folderPath}.moved`, folderPath);

    expect(settingsStore.content.lightPicture).toEqual(lightPicture);
    expect(await listCopies()).toEqual([lightPicture.fileName]);
    expect((await copy(secondPng)).status).toBe('copied');
  });

  it('leaves no partial file when writing fails in the middle', async () => {
    const { fileName } = await copyForSettings(firstPng);
    await fs.rm(path.join(folderPath, fileName));
    // A folder in place of the copy makes the last step fail.
    await fs.mkdir(path.join(folderPath, fileName));

    await expect(copy(firstPng)).rejects.toThrow();
    expect(await listCopies()).toEqual([fileName]);
  });

  it('removes the old copy only after the settings refer to the new one', async () => {
    const first = await copyForSettings(firstPng);
    await settingsStore.change({ lightPicture: first });
    await backgroundPictures.removeUnused();
    const second = await copyForSettings(secondPng);

    // For example the picture of the other appearance was removed at this moment.
    await backgroundPictures.removeUnused();
    expect(await listCopies()).toEqual([first.fileName, second.fileName].sort());

    await settingsStore.change({ lightPicture: second });
    await backgroundPictures.removeUnused();
    expect(await listCopies()).toEqual([second.fileName]);

    await settingsStore.change({ lightPicture: null });
    await backgroundPictures.removeUnused();
    expect(await listCopies()).toEqual([]);
  });

  it('keeps a copy that the other appearance uses', async () => {
    const picture = await copyForSettings(firstPng);
    await settingsStore.change({ lightPicture: picture, darkPicture: picture });
    await settingsStore.change({ lightPicture: null });
    await backgroundPictures.removeUnused();

    expect(await listCopies()).toEqual([picture.fileName]);
  });

  it('keeps both copies while the new settings are not on disk', async () => {
    const first = await copyForSettings(firstPng);
    await settingsStore.change({ lightPicture: first });
    const settingsPath = path.join(userDataPath, 'settings.json');
    await fs.rename(settingsPath, `${settingsPath}.moved`);
    // A folder in place of the file makes writing fail.
    await fs.mkdir(settingsPath);
    const second = await copyForSettings(secondPng);
    await expect(settingsStore.change({ lightPicture: second })).rejects.toThrow();
    await backgroundPictures.removeUnused();

    expect(await listCopies()).toEqual([first.fileName, second.fileName].sort());

    await fs.rmdir(settingsPath);
    await fs.rename(`${settingsPath}.moved`, settingsPath);
    await restart();
    expect(settingsStore.content.lightPicture).toEqual(first);
    await backgroundPictures.removeUnused();
    expect(await listCopies()).toEqual([first.fileName]);
  });

  it('removes on the start what an interrupted change has left, and nothing else', async () => {
    const used = await copyForSettings(firstPng);
    await settingsStore.change({ darkPicture: used });
    await copyForSettings(secondPng);
    await writeFiles(folderPath, {
      [`.${used.fileName}.a1b2c3d4.tmp`]: 'partial',
      'my own.png': 'kept',
    });
    await restart();
    await backgroundPictures.removeUnused();

    expect(await listCopies()).toEqual([used.fileName, 'my own.png'].sort());
  });

  it('removes nothing when the settings could not be read', async () => {
    const lightPicture = await copyForSettings(firstPng);
    await settingsStore.change({ lightPicture });
    await writeFiles(userDataPath, { 'settings.json': '{ "lightPicture": ' });
    await restart();
    await backgroundPictures.removeUnused();

    expect(settingsStore.content.lightPicture).toBeNull();
    expect(await listCopies()).toEqual([lightPicture.fileName]);
  });

  it('does not give out a missing or damaged copy', async () => {
    const { fileName } = await copyForSettings(firstPng);
    await fs.writeFile(path.join(folderPath, fileName), firstPng.subarray(0, 40));
    expect(await backgroundPictures.read(fileName)).toBeNull();

    // Choosing the same picture repairs it.
    await copy(firstPng);
    expect(await backgroundPictures.read(fileName)).not.toBeNull();

    await fs.rm(path.join(folderPath, fileName));
    expect(await backgroundPictures.read(fileName)).toBeNull();
  });

  it.each(['', '../settings.json', '..\\settings.json', '%2e%2e/settings.json', 'my own.png'])(
    'does not read %j, which is not a name of a copy',
    async (fileName) => {
      await writeFiles(folderPath, { 'my own.png': firstPng });

      expect(await backgroundPictures.read(fileName)).toBeNull();
    },
  );
});
