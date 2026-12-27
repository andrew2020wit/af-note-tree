import { TestBed } from '@angular/core/testing';

import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { SettingsState } from '../settings/settings-state';
import { FakeApplicationBridge } from '../testing/fake-application-bridge';
import { KeyboardLanguage } from './keyboard-language';

describe('KeyboardLanguage', () => {
  let fakeBridge: FakeApplicationBridge;
  let settingsState: SettingsState;

  beforeEach(async () => {
    fakeBridge = new FakeApplicationBridge();
    fakeBridge.keyboardLanguage = 'uk';
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_BRIDGE, useValue: fakeBridge.bridge }],
    });
    settingsState = TestBed.inject(SettingsState);
    await settingsState.change({ isLanguageMarkerEnabled: false });
  });

  it('asks for the language only when the user wants to see it', async () => {
    const keyboardLanguage = TestBed.inject(KeyboardLanguage);
    TestBed.tick();
    expect(fakeBridge.isKeyboardLanguageWatched).toBe(false);

    await settingsState.change({ isLanguageMarkerEnabled: true });
    TestBed.tick();
    expect(keyboardLanguage.shownLanguage()).toBe('uk');

    await settingsState.change({ isLanguageMarkerEnabled: false });
    expect(keyboardLanguage.shownLanguage()).toBeNull();
    fakeBridge.switchKeyboard('en');
    await settingsState.change({ isLanguageMarkerEnabled: true });
    expect(keyboardLanguage.shownLanguage()).toBe('en');
  });
});
