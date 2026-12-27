import { inject, Injectable, signal } from '@angular/core';

import { defaultSettings, type Settings } from '../../../shared/settings';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { Notices } from '../notices/notices';

/** User settings, kept in the main process. */
@Injectable({ providedIn: 'root' })
export class SettingsState {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly notices = inject(Notices);
  private readonly settingsSignal = signal<Settings>(defaultSettings);

  readonly settings = this.settingsSignal.asReadonly();

  async load(): Promise<void> {
    const { settings, damagedFilePath } = await this.applicationBridge.getSettings();
    this.settingsSignal.set(settings);

    if (damagedFilePath !== null) {
      this.notices.show(
        `The settings file was damaged, so the settings were reset. A copy of it is kept in ${damagedFilePath}`,
      );
    }
  }

  toggleFocusMode(): Promise<void> {
    return this.change({ isFocusModeEnabled: !this.settings().isFocusModeEnabled });
  }

  /** The changes apply at once and stay until restart even if they cannot be written. */
  async change(changes: Partial<Settings>): Promise<void> {
    this.settingsSignal.update((settings) => ({ ...settings, ...changes }));

    try {
      await this.applicationBridge.changeSettings(changes);
    } catch (error) {
      this.notices.show('Could not save the settings.', error);
    }
  }
}
