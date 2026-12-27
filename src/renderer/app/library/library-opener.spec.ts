import { TestBed } from '@angular/core/testing';

import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { Notices } from '../notices/notices';
import { FakeApplicationBridge } from '../testing/fake-application-bridge';
import { LibraryOpener } from './library-opener';
import { LibraryState } from './library-state';

describe('LibraryOpener', () => {
  let fakeBridge: FakeApplicationBridge;
  let libraryOpener: LibraryOpener;

  beforeEach(() => {
    fakeBridge = new FakeApplicationBridge();
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_BRIDGE, useValue: fakeBridge.bridge }],
    });
    libraryOpener = TestBed.inject(LibraryOpener);
  });

  it('asks for a folder on the first start and remembers it', async () => {
    await libraryOpener.start();
    expect(libraryOpener.openingState()).toEqual({ status: 'folderNotChosen' });

    await libraryOpener.chooseFolder();
    expect(libraryOpener.openingState()).toEqual({ status: 'folderNotChosen' });

    fakeBridge.chosenFolderPath = 'C:\\Notes';
    await libraryOpener.chooseFolder();
    expect(libraryOpener.openingState()).toEqual({ status: 'opened' });
    expect(TestBed.inject(LibraryState).folderPath()).toBe('C:\\Notes');
    expect(fakeBridge.settings.libraryPath).toBe('C:\\Notes');
  });

  it('remembers a foreign folder only after a confirmation', async () => {
    const openLibrary = vi
      .spyOn(fakeBridge.bridge, 'openLibrary')
      .mockResolvedValueOnce({ status: 'confirmationRequired' });
    fakeBridge.chosenFolderPath = 'C:\\Photos';
    await libraryOpener.chooseFolder();

    expect(libraryOpener.openingState()).toEqual({
      status: 'confirmationRequired',
      folderPath: 'C:\\Photos',
    });
    expect(fakeBridge.settings.libraryPath).toBeNull();

    await libraryOpener.openFolder('C:\\Photos', true);
    expect(openLibrary).toHaveBeenLastCalledWith('C:\\Photos', true);
    expect(fakeBridge.settings.libraryPath).toBe('C:\\Photos');
  });

  it('keeps the setting when the folder is missing or cannot be opened', async () => {
    const folderPath = 'E:\\Notes';
    fakeBridge.settings = { ...fakeBridge.settings, libraryPath: folderPath };
    vi.spyOn(fakeBridge.bridge, 'openLibrary')
      .mockResolvedValueOnce({ status: 'folderMissing' })
      .mockRejectedValueOnce(new Error('Access is denied'));

    await libraryOpener.start();
    expect(libraryOpener.openingState()).toEqual({ status: 'folderMissing', folderPath });

    await libraryOpener.openFolder(folderPath);
    expect(libraryOpener.openingState()).toEqual({
      status: 'failed',
      folderPath,
      details: 'Access is denied',
    });
    expect(fakeBridge.settings.libraryPath).toBe(folderPath);
  });

  it('opens the library even if the settings cannot be saved', async () => {
    vi.spyOn(fakeBridge.bridge, 'changeSettings').mockRejectedValue(new Error('Disk is full'));
    await libraryOpener.openFolder('C:\\Notes');

    expect(libraryOpener.openingState()).toEqual({ status: 'opened' });
    expect(TestBed.inject(Notices).notices()).toHaveLength(1);
  });

  it('reports settings that were reset', async () => {
    fakeBridge.damagedFilePath = 'C:\\settings.damaged.json';
    await libraryOpener.start();

    expect(TestBed.inject(Notices).notices()[0]?.text).toContain('C:\\settings.damaged.json');
  });
});
