import { computed, DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';

import { getPictureUrl } from '../../../shared/background-picture';
import {
  type Appearance,
  type ResolvedNoteColors,
  resolveNoteColors,
} from '../../../shared/note-colors';
import type { NoteColors } from '../../../shared/settings';
import { SettingsState } from '../settings/settings-state';
import { PictureLoader } from './picture-loader';
import { ScreenScale } from './screen-scale';

const longestPictureWaitMilliseconds = 300;

/** Names of the settings that each appearance has its own. */
const settingNames = {
  light: {
    colors: 'lightColors',
    picture: 'lightPicture',
    pictureStrength: 'lightPictureStrength',
  },
  dark: { colors: 'darkColors', picture: 'darkPicture', pictureStrength: 'darkPictureStrength' },
} as const;

/** How notes look with the current settings. */
@Injectable({ providedIn: 'root' })
export class NoteAppearance {
  private readonly settings = inject(SettingsState).settings;
  private readonly pictureLoader = inject(PictureLoader);
  private readonly screenScale = inject(ScreenScale).scale;
  private readonly isDark = signal(false);

  /** The main process applies the setting to the whole window, and the page follows it. */
  readonly appearance = computed<Appearance>(() => (this.isDark() ? 'dark' : 'light'));
  readonly settingNames = computed(() => settingNames[this.appearance()]);
  /** The picture from the settings, also when it cannot be shown. */
  private readonly chosenPicture = computed(() => this.settings()[this.settingNames().picture]);
  readonly isPictureBroken = computed(() => {
    const picture = this.chosenPicture();

    return picture !== null && this.pictureLoader.isBroken(picture.fileName);
  });

  /** What is really behind the note. */
  readonly shownPicture = computed(() => (this.isPictureBroken() ? null : this.chosenPicture()));
  readonly pictureStrength = computed(() => this.settings()[this.settingNames().pictureStrength]);

  readonly colors = computed(() => this.resolveColors(this.settings()[this.settingNames().colors]));

  /**
   * Layers for `background-image`, or `null` when there is no picture. One pixel of the picture is
   * one pixel of the screen, so a texture is sharp at any scale and its tiles meet exactly.
   */
  readonly pictureLayers = computed(() => {
    const picture = this.shownPicture();

    if (!picture) {
      return null;
    }

    const image = `image-set(url("${getPictureUrl(picture.fileName)}") ${this.screenScale()}x)`;
    const strength = this.pictureStrength();

    // The color over the picture looks exactly like a more transparent picture over the color.
    return strength === 100
      ? image
      : `linear-gradient(color-mix(in srgb, var(--note-background) ${100 - strength}%, transparent) 0 0), ${image}`;
  });

  readonly fontFamily = computed(() => {
    const { fontFamily } = this.settings();

    return fontFamily === null ? null : createFontFamilyValue(fontFamily);
  });

  constructor() {
    const { defaultView: window } = inject(DOCUMENT);
    // jsdom has no media queries.
    const mediaQueryList = window?.matchMedia?.('(prefers-color-scheme: dark)');

    if (mediaQueryList) {
      const follow = (): void => this.isDark.set(mediaQueryList.matches);
      follow();
      mediaQueryList.addEventListener('change', follow);
      inject(DestroyRef).onDestroy(() => mediaQueryList.removeEventListener('change', follow));
    }
  }

  /** Colors of a note that has these ones chosen, together with the current picture. */
  resolveColors(noteColors: NoteColors): ResolvedNoteColors {
    const picture = this.shownPicture();

    return resolveNoteColors(
      this.appearance(),
      noteColors,
      picture && { color: picture.averageColor, strength: this.pictureStrength() },
    );
  }

  /**
   * Resolves when a note can be shown together with its picture. Otherwise the plain background
   * would be seen for a moment. A slow picture appears later by itself.
   */
  async waitForPicture(): Promise<void> {
    const picture = this.chosenPicture();

    if (picture) {
      await Promise.race([
        this.pictureLoader.load(picture.fileName),
        new Promise((resolve) => setTimeout(resolve, longestPictureWaitMilliseconds)),
      ]);
    }
  }
}

/**
 * Names of installed fonts may have characters that CSS allows only in quotes. A list of fonts
 * is left as it is. The font of the application is used for what the chosen one does not have.
 */
export function createFontFamilyValue(fontFamily: string): string {
  const value = /[,'"]/.test(fontFamily) ? fontFamily : `"${fontFamily.replaceAll('\\', '\\\\')}"`;

  return `${value}, var(--font-family)`;
}
