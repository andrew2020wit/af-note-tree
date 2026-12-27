import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';

import { getPictureUrl } from '../../../shared/background-picture';
import { SettingsState } from '../settings/settings-state';
import { createPictureSample, type PictureSample } from './picture-sample';

/** Parts on each side of the picture. The browser makes it smaller, which gives their colors. */
const sampleSize = 16;

/** Loads the pictures from the settings before they are shown, and tells which ones are broken. */
@Injectable({ providedIn: 'root' })
export class PictureLoader {
  private readonly settings = inject(SettingsState).settings;
  /** The browser does not load a picture again while its element exists. `null` is a failure. */
  private readonly loadings = new Map<string, Promise<HTMLImageElement | null>>();
  private readonly brokenFileNames = signal<ReadonlySet<string>>(new Set());

  constructor() {
    const lightFileName = computed(() => this.settings().lightPicture?.fileName);
    const darkFileName = computed(() => this.settings().darkPicture?.fileName);

    // The picture of the other appearance is loaded too, because Windows can switch at any time.
    effect(() => {
      const fileNames = [lightFileName(), darkFileName()].filter((name) => name !== undefined);

      untracked(() => this.keepOnly(new Set(fileNames)));
    });
  }

  /** Whether the copy is missing or damaged. */
  isBroken(fileName: string): boolean {
    return this.brokenFileNames().has(fileName);
  }

  /** Resolves when the picture can be shown at once. Returns `false` when it is broken. */
  async load(fileName: string): Promise<boolean> {
    const loading = this.loadings.get(fileName) ?? this.loadImage(fileName);
    this.loadings.set(fileName, loading);

    const isBroken = (await loading) === null;

    if (isBroken) {
      // The user may choose the same picture once more.
      this.loadings.delete(fileName);
    }

    if (isBroken !== this.isBroken(fileName)) {
      this.brokenFileNames.update((brokenFileNames) => {
        const otherFileNames = [...brokenFileNames].filter((name) => name !== fileName);

        return new Set(isBroken ? [...otherFileNames, fileName] : otherFileNames);
      });
    }

    return !isBroken;
  }

  /** Returns `null` when the picture is broken. */
  async readSample(fileName: string): Promise<PictureSample | null> {
    const image = await this.loadImage(fileName, 'anonymous');
    const context = new OffscreenCanvas(sampleSize, sampleSize).getContext('2d', {
      willReadFrequently: true,
    });

    if (!image || !context) {
      return null;
    }

    try {
      // Unlike loading, this fails when the pixels are damaged.
      const imageBitmap = await createImageBitmap(image, {
        resizeWidth: sampleSize,
        resizeHeight: sampleSize,
        resizeQuality: 'high',
      });
      context.drawImage(imageBitmap, 0, 0);
      imageBitmap.close();
    } catch {
      return null;
    }

    return createPictureSample(context.getImageData(0, 0, sampleSize, sampleSize).data);
  }

  private keepOnly(fileNames: ReadonlySet<string>): void {
    for (const loadedFileName of this.loadings.keys()) {
      if (!fileNames.has(loadedFileName)) {
        this.loadings.delete(loadedFileName);
      }
    }

    for (const fileName of fileNames) {
      void this.load(fileName);
    }
  }

  private async loadImage(
    fileName: string,
    crossOrigin: 'anonymous' | null = null,
  ): Promise<HTMLImageElement | null> {
    const image = new Image();
    // Pixels can be read only with it. Styles load pictures without it.
    image.crossOrigin = crossOrigin;
    image.src = getPictureUrl(fileName);

    try {
      await image.decode();

      return image;
    } catch {
      return null;
    }
  }
}
