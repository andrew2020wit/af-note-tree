import { describe, expect, it } from 'vitest';

import { type MessageWindow, WindowsKeyboardLanguage } from './windows-keyboard-language';
import {
  type KeyboardLayouts,
  parseKeyboardLayouts,
  readKeyboardLayouts,
} from './windows-keyboard-layouts';
import { findLanguageCode } from './windows-language-codes';

const english = 0x04090409;
const russian = 0x04190419;
/** The upper half of its handle makes the number negative. */
const ukrainian = 0xf0a80422 | 0;

class FakeMessageWindow implements MessageWindow {
  readonly callbacks = new Map<number, (wParam: Buffer, lParam: Buffer) => void>();

  hookWindowMessage(message: number, callback: (wParam: Buffer, lParam: Buffer) => void): void {
    this.callbacks.set(message, callback);
  }

  send(message: number, layout: number): void {
    const lParam = Buffer.alloc(8);
    lParam.writeBigInt64LE(BigInt(layout));
    this.callbacks.get(message)?.(Buffer.alloc(8), lParam);
  }
}

describe('WindowsKeyboardLanguage', () => {
  function readLanguage(keyboardLayouts: KeyboardLayouts): Promise<string | null> {
    return new WindowsKeyboardLanguage(new FakeMessageWindow(), () =>
      Promise.resolve(keyboardLayouts),
    ).read();
  }

  it('takes the language from the message about another layout', () => {
    const fakeMessageWindow = new FakeMessageWindow();
    const languages: (string | null)[] = [];
    new WindowsKeyboardLanguage(fakeMessageWindow).onChange((language) => languages.push(language));

    for (const layout of [english, russian, ukrainian]) {
      fakeMessageWindow.send(0x0051, layout);
    }

    fakeMessageWindow.callbacks.get(0x0051)?.(Buffer.alloc(0), Buffer.alloc(0));
    expect(languages).toEqual(['en', 'ru', 'uk', null]);
  });

  it('reads the language only when there are several', async () => {
    const dvorak = 0xf0020409 | 0;

    expect(
      await readLanguage({ currentLayout: ukrainian, installedLayouts: [english, ukrainian] }),
    ).toBe('uk');
    expect(
      await readLanguage({ currentLayout: dvorak, installedLayouts: [english, dvorak] }),
    ).toBeNull();
  });
});

describe('parseKeyboardLayouts', () => {
  it('reads the current layout and the installed ones', () => {
    expect(parseKeyboardLayouts('68748313\r\n68748313\r\n67699721\r\n-257424350\r\n')).toEqual({
      currentLayout: russian,
      installedLayouts: [russian, english, ukrainian],
    });
  });

  it.each(['', 'Access is denied', '68748313 ru'])('rejects "%s"', (output) => {
    expect(() => parseKeyboardLayouts(output)).toThrow();
  });
});

/** Longer than the application waits: PowerShell starts slowly on the computers of GitHub. */
const systemTimeoutMilliseconds = 15_000;

describe('readKeyboardLayouts', () => {
  it.runIf(process.platform === 'win32')(
    'asks the real system',
    async () => {
      const { currentLayout, installedLayouts } = await readKeyboardLayouts();

      expect(installedLayouts).toContain(currentLayout);
      expect(findLanguageCode(currentLayout)).toMatch(/^[a-z]{2,3}$/);
    },
    systemTimeoutMilliseconds,
  );
});

describe('findLanguageCode', () => {
  it.each([
    [0x0409, 'en'],
    [0x0809, 'en'],
    [0x0419, 'ru'],
    [0x0422, 'uk'],
    [0x0415, 'pl'],
    [0x0407, 'de'],
    [0x0411, 'ja'],
    [0x0464, 'fil'],
    [0x0475, 'haw'],
    [0x0491, 'gd'],
    [0x0492, 'ku'],
    [0x041a, 'hr'],
    [0x0c1a, 'sr'],
    [0x141a, 'bs'],
    [0x0414, 'nb'],
    [0x0814, 'nn'],
    [0x048c, 'fa'],
    // Languages without their own id get temporary ones.
    [0x2000, null],
    [0x047b, null],
    [0x04ff, null],
  ])('knows the language 0x%s', (languageId, code) => {
    expect(findLanguageCode(languageId)).toBe(code);
  });
});
