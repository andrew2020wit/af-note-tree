import { describe, expect, it } from 'vitest';

import { formatDateAndTime, LibraryService } from './library-service';
import { createTemporaryFolder, writeFiles } from './testing/temporary-folder';

describe('LibraryService', () => {
  it('asks before turning a folder with other files into a library', async () => {
    const folderPath = await createTemporaryFolder();
    await writeFiles(folderPath, { 'photo.jpg': 'photo' });
    const libraryService = new LibraryService();

    expect(await libraryService.openLibrary(folderPath, false)).toEqual({
      status: 'confirmationRequired',
    });
    expect(() => libraryService.libraryStore).toThrow('No library is open');

    expect(await libraryService.openLibrary(folderPath, true)).toMatchObject({ status: 'opened' });
  });

  it('keeps the current library when another one cannot be opened', async () => {
    const folderPath = await createTemporaryFolder();
    const libraryService = new LibraryService();
    await libraryService.openLibrary(folderPath, false);

    expect(await libraryService.openLibrary(`${folderPath}-missing`, false)).toEqual({
      status: 'folderMissing',
    });
    expect((await libraryService.readLibrary()).folderPath).toBe(folderPath);
  });

  it('finishes writing to the current library before it opens another one', async () => {
    const folderPath = await createTemporaryFolder();
    const libraryService = new LibraryService();
    await libraryService.openLibrary(folderPath, false);
    const { libraryStore } = libraryService;
    let isBookWritten = false;
    const creation = libraryStore.createBook('Work').then(() => (isBookWritten = true));
    await libraryService.openLibrary(await createTemporaryFolder(), false);

    expect(isBookWritten).toBe(true);
    expect(libraryService.libraryStore).not.toBe(libraryStore);
    await creation;
  });
});

describe('formatDateAndTime', () => {
  it('pads numbers', () => {
    expect(formatDateAndTime(new Date(2026, 0, 31, 9, 5, 0))).toBe('2026-01-31 09:05:00');
  });
});
