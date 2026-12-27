import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  KeyboardLanguage,
  type KeyboardLanguageListener,
  type KeyboardLanguageSource,
} from './keyboard-language';

describe('KeyboardLanguage', () => {
  let keyboardLanguage: KeyboardLanguage;
  let toldLanguages: (string | null)[];
  let switchLayout: KeyboardLanguageListener;
  let finishReading: KeyboardLanguageListener;
  let failReading: (error: Error) => void;
  let reading: Promise<string | null>;
  let readCount: number;

  const source: KeyboardLanguageSource = {
    onChange: (listener) => (switchLayout = listener),
    read: () => {
      readCount++;

      return reading;
    },
  };

  beforeEach(() => {
    keyboardLanguage = new KeyboardLanguage();
    toldLanguages = [];
    readCount = 0;
    reading = new Promise((resolve, reject) => {
      finishReading = resolve;
      failReading = reject;
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  const tellPage = (language: string | null): void => void toldLanguages.push(language);

  it('tells the first language and every other one after it', async () => {
    keyboardLanguage.attachWindow(source, tellPage);
    finishReading('uk');
    await keyboardLanguage.watch();
    switchLayout('en');

    expect(toldLanguages).toEqual(['uk', 'en']);
  });

  it('does nothing until the page needs the language', () => {
    keyboardLanguage.attachWindow(source, tellPage);
    switchLayout('en');

    expect(toldLanguages).toEqual([]);
    expect(readCount).toBe(0);
  });

  it('does not read the first language when it knows a newer one', async () => {
    keyboardLanguage.attachWindow(source, tellPage);
    switchLayout('en');
    await keyboardLanguage.watch();

    expect(toldLanguages).toEqual(['en']);
    expect(readCount).toBe(0);
  });

  it('prefers a switch that happens during the reading', async () => {
    keyboardLanguage.attachWindow(source, tellPage);
    const watching = keyboardLanguage.watch();
    switchLayout('en');
    finishReading('uk');
    await watching;

    expect(toldLanguages).toEqual(['en', 'en']);
  });

  it('reads once and tells a page that is loaded again', async () => {
    keyboardLanguage.attachWindow(source, tellPage);
    finishReading('uk');
    await Promise.all([keyboardLanguage.watch(), keyboardLanguage.watch()]);
    await keyboardLanguage.watch();

    expect(toldLanguages).toEqual(['uk', 'uk', 'uk']);
    expect(readCount).toBe(1);
  });

  it('goes on after a failure to read the first language', async () => {
    keyboardLanguage.attachWindow(source, tellPage);
    failReading(new Error('There is no PowerShell'));
    await keyboardLanguage.watch();
    switchLayout('uk');

    expect(toldLanguages).toEqual([null, 'uk']);
  });

  it('never lets a failure out', async () => {
    const failingSource: KeyboardLanguageSource = {
      onChange: () => {
        throw new Error('No messages');
      },
      read: () => {
        throw new Error('No layout');
      },
    };
    keyboardLanguage.attachWindow(failingSource, () => {
      throw new Error('The window is closed');
    });

    await expect(keyboardLanguage.watch()).resolves.toBeUndefined();
  });

  it('does not know the language on a system without a source', async () => {
    keyboardLanguage.attachWindow(null, tellPage);
    await keyboardLanguage.watch();

    expect(toldLanguages).toEqual([null]);
  });
});
