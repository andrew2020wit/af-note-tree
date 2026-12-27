import { TestBed } from '@angular/core/testing';

import { defaultSettings } from '../../../shared/settings';
import { SettingsState } from '../settings/settings-state';
import type { FakeApplicationBridge } from '../testing/fake-application-bridge';
import { createPicture, stubPictureLoading } from '../testing/fake-pictures';
import { LibraryFixture, settle } from '../testing/library-fixture';
import { NoteAppearance } from './note-appearance';

describe('NoteAppearance with a picture', () => {
  let fakeBridge: FakeApplicationBridge;
  let noteAppearance: NoteAppearance;
  const picture = createPicture(1, { averageColor: '#101010ff' });
  const brokenFileNames = new Set<string>();

  beforeEach(() => {
    vi.useFakeTimers();
    brokenFileNames.clear();
    stubPictureLoading(brokenFileNames);
    fakeBridge = new LibraryFixture().fakeBridge;
    noteAppearance = TestBed.inject(NoteAppearance);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows only the picture of the current appearance', async () => {
    await TestBed.inject(SettingsState).change({ darkPicture: picture });
    expect(noteAppearance.pictureLayers()).toBeNull();

    await TestBed.inject(SettingsState).change({ lightPicture: picture });
    expect(noteAppearance.pictureLayers()).toBe(
      `image-set(url("app://backgrounds/${picture.fileName}") 1x)`,
    );
  });

  it('covers a weaker picture with the background color', async () => {
    await TestBed.inject(SettingsState).change({ lightPicture: picture, lightPictureStrength: 30 });

    expect(noteAppearance.pictureLayers()).toMatch(
      /^linear-gradient\(.*var\(--note-background\) 70%, transparent\).*\), image-set\(/,
    );
  });

  it('chooses text for the picture, and for the plain background when it is broken', async () => {
    await TestBed.inject(SettingsState).change({ lightPicture: picture });
    expect(noteAppearance.colors()).toMatchObject({ scheme: 'dark', background: '#ffffff' });
    await TestBed.inject(SettingsState).change({ lightPictureStrength: 10 });
    expect(noteAppearance.colors().scheme).toBe('light');

    const brokenPicture = createPicture(2, { averageColor: '#101010ff' });
    brokenFileNames.add(brokenPicture.fileName);
    await TestBed.inject(SettingsState).change({
      lightPicture: brokenPicture,
      lightPictureStrength: 100,
    });
    await settle();

    expect(noteAppearance.isPictureBroken()).toBe(true);
    expect(noteAppearance.pictureLayers()).toBeNull();
    expect(noteAppearance.colors()).toMatchObject({ scheme: 'light', surface: '#ffffff' });
  });

  it('does not wait long for a slow picture', async () => {
    fakeBridge.settings = { ...defaultSettings, lightPicture: picture };
    await TestBed.inject(SettingsState).load();
    HTMLImageElement.prototype.decode = () => new Promise(() => undefined);
    let isWaiting = true;
    void noteAppearance.waitForPicture().then(() => (isWaiting = false));

    await vi.advanceTimersByTimeAsync(100);
    expect(isWaiting).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(isWaiting).toBe(false);
    expect(noteAppearance.isPictureBroken()).toBe(false);
  });
});
