import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NoteAppearance } from '../appearance/note-appearance';
import { PictureLoader } from '../appearance/picture-loader';
import { Notices } from '../notices/notices';
import type { FakeApplicationBridge } from '../testing/fake-application-bridge';
import { createPicture, stubPictureLoading } from '../testing/fake-pictures';
import { LibraryFixture } from '../testing/library-fixture';
import { SettingsPanel } from './settings-panel';
import { SettingsState } from './settings-state';

describe('SettingsPanel', () => {
  let fixture: ComponentFixture<SettingsPanel>;
  let fakeBridge: FakeApplicationBridge;
  let element: HTMLElement;

  function getField(id: string): HTMLInputElement {
    const field = element.querySelector<HTMLInputElement>(`#${id}`);

    if (!field) {
      throw new Error(`There is no field "${id}"`);
    }

    return field;
  }

  function type(id: string, value: string): void {
    const field = getField(id);
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    TestBed.tick();
  }

  function finishTyping(id: string): void {
    getField(id).dispatchEvent(new Event('change', { bubbles: true }));
    TestBed.tick();
  }

  function findResetButton(name: string): HTMLButtonElement | null {
    return element.querySelector(`[aria-label^="Reset “${name}”"]`);
  }

  beforeEach(async () => {
    // jsdom does not know this pseudo-class.
    vi.spyOn(HTMLSelectElement.prototype, 'matches').mockReturnValue(false);
    fakeBridge = new LibraryFixture().fakeBridge;
    fixture = TestBed.createComponent(SettingsPanel);
    element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('applies a number while it is typed, but only within the limits', () => {
    type('font-size', '1');
    expect(fakeBridge.settings.fontSize).toBe(15);
    type('font-size', '18');
    expect(fakeBridge.settings.fontSize).toBe(18);

    type('font-size', '180');
    expect(fakeBridge.settings.fontSize).toBe(18);
    finishTyping('font-size');
    expect(fakeBridge.settings.fontSize).toBe(40);
    expect(getField('font-size').value).toBe('40');

    type('font-size', '');
    finishTyping('font-size');
    expect(fakeBridge.settings.fontSize).toBe(40);
    expect(getField('font-size').value).toBe('40');
  });

  it('changes the delay in seconds and goes to round values', () => {
    type('autosave-delay', '0.75');
    expect(fakeBridge.settings.autosaveDelayMilliseconds).toBe(750);
    const [lessButton, moreButton] =
      getField('autosave-delay').parentElement!.querySelectorAll('button');
    moreButton!.click();
    TestBed.tick();
    expect(fakeBridge.settings.autosaveDelayMilliseconds).toBe(1000);
    lessButton!.click();
    TestBed.tick();
    expect(fakeBridge.settings.autosaveDelayMilliseconds).toBe(500);
    expect(lessButton!.disabled).toBe(true);
  });

  it('changes the time of the language marker, which needs the marker itself', () => {
    type('language-marker-seconds', '10');
    expect(fakeBridge.settings.languageMarkerSeconds).toBe(10);

    getField('language-marker').click();
    TestBed.tick();
    expect(document.getElementById('language-marker-seconds')).toBeNull();
    expect(fakeBridge.settings.languageMarkerSeconds).toBe(10);
  });

  it('returns a setting to its default and keeps the focus in its row', () => {
    expect(findResetButton('Size')).toBeNull();
    type('font-size', '20');
    findResetButton('Size')!.click();
    TestBed.tick();

    expect(fakeBridge.settings.fontSize).toBe(15);
    expect(findResetButton('Size')).toBeNull();
    expect(document.activeElement).toBe(getField('font-size'));
  });

  it('accepts a color with and without the sign, and restores unfinished text', () => {
    type('color-background', 'FBF4E4');
    expect(fakeBridge.settings.lightColors.background).toBe('#fbf4e4');
    type('color-background', '#12');
    expect(fakeBridge.settings.lightColors.background).toBe('#fbf4e4');
    finishTyping('color-background');
    expect(getField('color-background').value).toBe('#fbf4e4');
    expect(fakeBridge.settings.darkColors.background).toBeNull();
  });

  it('warns about text that is hard to read', () => {
    type('color-text', '#ffffff');
    expect(element.querySelector('[role="status"]')?.textContent).toContain('hard to read');
    findResetButton('Text')!.click();
    TestBed.tick();
    expect(element.querySelector('[role="status"]')?.textContent).toBe('');
  });

  it('chooses readable colors for the background of the user', () => {
    type('color-background', '#101010');

    expect(TestBed.inject(NoteAppearance).colors().scheme).toBe('dark');
    expect(element.querySelector('[role="status"]')?.textContent).toBe('');
  });

  it('switches the marker of the keyboard language', () => {
    expect(getField('language-marker').checked).toBe(true);
    getField('language-marker').click();

    expect(fakeBridge.settings.isLanguageMarkerEnabled).toBe(false);
  });

  it('switches the completion of words', () => {
    expect(getField('word-completion').checked).toBe(true);
    getField('word-completion').click();

    expect(fakeBridge.settings.isWordCompletionEnabled).toBe(false);
  });

  it('changes the text for Shift+Tab, keeps its spaces and returns the default', () => {
    expect(getField('inserted-text').value).toBe(' => ');
    expect(findResetButton('Shift+Tab inserts')).toBeNull();
    type('inserted-text', ' - ');
    expect(fakeBridge.settings.insertedText).toBe(' - ');
    type('inserted-text', '');
    expect(fakeBridge.settings.insertedText).toBe('');

    findResetButton('Shift+Tab inserts')!.click();
    TestBed.tick();
    expect(fakeBridge.settings.insertedText).toBe(' => ');
    expect(getField('inserted-text').value).toBe(' => ');
  });

  it('switches the appearance and focus mode', () => {
    element.querySelector<HTMLInputElement>('[value="dark"]')!.click();
    getField('focus-mode').click();

    expect(fakeBridge.settings).toMatchObject({ appearance: 'dark', isFocusModeEnabled: true });
  });

  it('offers a font from the settings even if it is not installed', async () => {
    await TestBed.inject(SettingsState).change({ fontFamily: '04b_03' });
    TestBed.tick();

    expect(element.querySelector<HTMLOptionElement>('option:checked')?.value).toBe('04b_03');
    expect(TestBed.inject(NoteAppearance).fontFamily()).toBe('"04b_03", var(--font-family)');
  });

  describe('with a background picture', () => {
    const picture = createPicture(1, { averageColor: '#ffffffff' });
    const { fileName, originalName } = picture;
    const brokenFileNames = new Set<string>();

    async function choosePicture(): Promise<void> {
      getField('picture').click();
      await fixture.whenStable();
    }

    function getStatus(): string {
      return element.querySelector('[role="status"]')?.textContent.trim() ?? '';
    }

    beforeEach(() => {
      brokenFileNames.clear();
      stubPictureLoading(brokenFileNames);
      fakeBridge.choosePictureResult = { status: 'copied', picture: { fileName, originalName } };
      vi.spyOn(TestBed.inject(PictureLoader), 'readSample').mockImplementation((name) =>
        Promise.resolve(
          brokenFileNames.has(name)
            ? null
            : { averageColor: '#ffffffff', partColors: ['#ffffffff', '#ffffffff', '#202020ff'] },
        ),
      );
    });

    it('chooses it for the current appearance and removes it', async () => {
      expect(document.getElementById('picture-strength')).toBeNull();
      await choosePicture();
      expect(fakeBridge.settings).toMatchObject({ lightPicture: picture, darkPicture: null });
      expect(getField('picture').getAttribute('aria-label')).toContain(originalName);
      type('picture-strength', '30');
      expect(fakeBridge.settings.lightPictureStrength).toBe(30);

      findResetButton('Picture')!.click();
      TestBed.tick();
      expect(fakeBridge.settings).toMatchObject({ lightPicture: null, lightPictureStrength: 100 });
      expect(document.activeElement).toBe(getField('picture'));
      expect(document.getElementById('picture-strength')).toBeNull();
    });

    it('changes nothing when the choice is cancelled, rejected or fails', async () => {
      await choosePicture();
      const { notices } = TestBed.inject(Notices);
      fakeBridge.choosePictureResult = { status: 'cancelled' };
      await choosePicture();
      expect(notices()).toHaveLength(0);

      fakeBridge.choosePictureResult = {
        status: 'rejected',
        problem: { reason: 'tooManyPixels', width: 9000, height: 20 },
      };
      await choosePicture();
      expect(notices().at(-1)?.text).toContain('9000 × 20');

      vi.spyOn(fakeBridge.bridge, 'chooseBackgroundPicture').mockRejectedValueOnce(
        new Error('Disk is full'),
      );
      await choosePicture();
      expect(notices().at(-1)?.text).toContain('Disk is full');

      const brokenPicture = createPicture(2);
      brokenFileNames.add(brokenPicture.fileName);
      fakeBridge.choosePictureResult = { status: 'copied', picture: brokenPicture };
      await choosePicture();
      expect(notices().at(-1)?.text).toContain('This picture is damaged');
      expect(fakeBridge.settings.lightPicture).toEqual(picture);
    });

    it('tells how much of the picture is hard to read on, until it is weaker', async () => {
      await choosePicture();
      expect(getStatus()).toContain('about 35 % of the picture');

      type('picture-strength', '20');
      expect(getStatus()).toBe('');
    });

    it('tells about a broken copy and accepts the same picture again', async () => {
      brokenFileNames.add(fileName);
      await TestBed.inject(SettingsState).change({ lightPicture: picture });
      await fixture.whenStable();
      expect(getStatus()).toContain('missing or damaged');
      expect(document.getElementById('picture-strength')).toBeNull();

      brokenFileNames.clear();
      await choosePicture();
      expect(getStatus()).not.toContain('missing or damaged');
      expect(TestBed.inject(NoteAppearance).pictureLayers()).toContain(fileName);
    });
  });

  it('closes on Escape', () => {
    let isClosed = false;
    fixture.componentInstance.closed.subscribe(() => (isClosed = true));
    getField('font-size').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );

    expect(isClosed).toBe(true);
  });
});
