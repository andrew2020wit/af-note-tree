import { inject, Injectable, signal } from '@angular/core';

import {
  maximumPictureFileMegabytes,
  maximumPictureSide,
  type PictureCopy,
  type PictureProblem,
} from '../../../shared/background-picture';
import { NoteAppearance } from '../appearance/note-appearance';
import { PictureLoader } from '../appearance/picture-loader';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { Notices } from '../notices/notices';
import { SettingsState } from './settings-state';

/** Lets the user choose the picture behind the note in the current appearance. */
@Injectable({ providedIn: 'root' })
export class PictureChooser {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly noteAppearance = inject(NoteAppearance);
  private readonly pictureLoader = inject(PictureLoader);
  private readonly settingsState = inject(SettingsState);
  private readonly notices = inject(Notices);
  private readonly isChoosingSignal = signal(false);

  readonly isChoosing = this.isChoosingSignal.asReadonly();

  async choose(): Promise<void> {
    if (this.isChoosing()) {
      return;
    }

    this.isChoosingSignal.set(true);

    try {
      // Windows may switch the appearance in the meantime.
      const settingName = this.noteAppearance.settingNames().picture;
      const result = await this.applicationBridge.chooseBackgroundPicture();

      if (result.status === 'rejected') {
        this.notices.show(describeProblem(result.problem));
      } else if (result.status === 'copied') {
        await this.use(settingName, result.picture);
      }
    } catch (error) {
      this.notices.show('Could not copy the picture.', error);
    } finally {
      this.isChoosingSignal.set(false);
    }
  }

  /** The picture is drawn at once, because it is loaded before the setting changes. */
  private async use(
    settingName: 'lightPicture' | 'darkPicture',
    pictureCopy: PictureCopy,
  ): Promise<void> {
    const { fileName, originalName } = pictureCopy;
    const sample = await this.pictureLoader.readSample(fileName);

    if (sample === null || !(await this.pictureLoader.load(fileName))) {
      this.notices.show(describeProblem({ reason: 'damaged' }));
      return;
    }

    const { averageColor } = sample;
    await this.settingsState.change({ [settingName]: { fileName, originalName, averageColor } });
  }
}

function describeProblem(problem: PictureProblem): string {
  switch (problem.reason) {
    case 'unsupported':
      return 'This file is not a picture that can be used here. Choose a PNG, JPEG or WebP file.';
    case 'damaged':
      return 'This picture is damaged and cannot be shown. Choose another file.';
    case 'animated':
      return 'Animated pictures cannot be used as a background. Choose a still one.';
    case 'fileTooLarge':
      return `This file is too large for a background. Choose a picture of up to ${maximumPictureFileMegabytes} MB.`;
    case 'tooManyPixels':
      return `This picture is too large for a background: ${problem.width} × ${problem.height} pixels. Choose one of up to ${maximumPictureSide} pixels on each side.`;
  }
}
