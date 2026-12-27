import { computed, effect, inject, Injectable, signal } from '@angular/core';

import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { SettingsState } from '../settings/settings-state';

/** The language of the keyboard, for the marker near the cursor. */
@Injectable({ providedIn: 'root' })
export class KeyboardLanguage {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly settings = inject(SettingsState).settings;
  private readonly language = signal<string | null>(null);
  private readonly isEnabled = computed(() => this.settings().isLanguageMarkerEnabled);

  /** An ISO 639 code. `null` when it is not known or the user does not want to see it. */
  readonly shownLanguage = computed(() => (this.isEnabled() ? this.language() : null));

  constructor() {
    this.applicationBridge.onKeyboardLanguageChanged((language) => this.language.set(language));

    // Finding the language costs something, so it starts only when somebody needs it.
    const enabling = effect(() => {
      if (this.isEnabled()) {
        enabling.destroy();
        this.applicationBridge.watchKeyboardLanguage().catch(console.error);
      }
    });
  }
}
