import { inject, Injectable, signal } from '@angular/core';

import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { NoteAppearance } from '../appearance/note-appearance';
import { describeError, Notices } from '../notices/notices';
import { RememberedState } from '../settings/remembered-state';
import { SettingsState } from '../settings/settings-state';
import { LibraryState } from './library-state';

export type OpeningState =
  | { status: 'opening' }
  /** First start. */
  | { status: 'folderNotChosen' }
  | { status: 'confirmationRequired'; folderPath: string }
  | { status: 'folderMissing'; folderPath: string }
  | { status: 'failed'; folderPath: string; details: string }
  | { status: 'opened' };

/** Opens the library on startup and lets the user choose its folder. */
@Injectable({ providedIn: 'root' })
export class LibraryOpener {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly settingsState = inject(SettingsState);
  private readonly rememberedState = inject(RememberedState);
  private readonly libraryState = inject(LibraryState);
  private readonly noteAppearance = inject(NoteAppearance);
  private readonly notices = inject(Notices);
  private readonly openingStateSignal = signal<OpeningState>({ status: 'opening' });

  readonly openingState = this.openingStateSignal.asReadonly();

  /** Opens the library from the settings. */
  async start(): Promise<void> {
    try {
      await Promise.all([this.settingsState.load(), this.rememberedState.load()]);
    } catch (error) {
      this.notices.show('Could not load the settings.', error);
    }

    const { libraryPath } = this.settingsState.settings();

    if (libraryPath === null) {
      this.openingStateSignal.set({ status: 'folderNotChosen' });
    } else {
      await this.openFolder(libraryPath);
    }
  }

  async chooseFolder(): Promise<void> {
    let folderPath: string | null;

    try {
      folderPath = await this.applicationBridge.chooseLibraryFolder();
    } catch (error) {
      this.notices.show('Could not show the folder dialog.', error);
      return;
    }

    if (folderPath !== null) {
      await this.openFolder(folderPath);
    }
  }

  /** The folder becomes the library in the settings only after it is opened. */
  async openFolder(folderPath: string, isForeignFolderConfirmed = false): Promise<void> {
    this.openingStateSignal.set({ status: 'opening' });

    try {
      const [result] = await Promise.all([
        this.applicationBridge.openLibrary(folderPath, isForeignFolderConfirmed),
        this.noteAppearance.waitForPicture(),
      ]);

      if (result.status !== 'opened') {
        this.openingStateSignal.set({ status: result.status, folderPath });
        return;
      }

      this.libraryState.setLibrary(result.library);
    } catch (error) {
      this.openingStateSignal.set({ status: 'failed', folderPath, details: describeError(error) });
      return;
    }

    this.openingStateSignal.set({ status: 'opened' });

    if (this.settingsState.settings().libraryPath !== folderPath) {
      await this.settingsState.change({ libraryPath: folderPath });
    }
  }
}
