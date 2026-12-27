import type { KeyboardLanguageListener, KeyboardLanguageSource } from './keyboard-language';
import { readKeyboardLayouts } from './windows-keyboard-layouts';
import { findLanguageCode } from './windows-language-codes';

/** The part of `BrowserWindow` that is needed here. */
export interface MessageWindow {
  hookWindowMessage(message: number, callback: (wParam: Buffer, lParam: Buffer) => void): void;
}

/** `WM_INPUTLANGCHANGE`. Its `lParam` is the handle of the new layout. */
const layoutChangedMessage = 0x0051;

/**
 * Windows sends a message to the window when the layout is switched, and also when the window
 * becomes active after a switch in another program. So nothing has to be asked again and again.
 * Only the layout from before the first message has to be read in another way.
 */
export class WindowsKeyboardLanguage implements KeyboardLanguageSource {
  private readonly messageWindow: MessageWindow;
  private readonly readLayouts: typeof readKeyboardLayouts;

  constructor(messageWindow: MessageWindow, readLayouts = readKeyboardLayouts) {
    this.messageWindow = messageWindow;
    this.readLayouts = readLayouts;
  }

  onChange(listener: KeyboardLanguageListener): void {
    this.messageWindow.hookWindowMessage(layoutChangedMessage, (_wParam, lParam) => {
      // The lower half of the handle is the language, the upper one is the layout.
      listener(lParam.length >= 2 ? findLanguageCode(lParam.readUInt16LE()) : null);
    });
  }

  /** With only one language there is nothing to tell the user. */
  async read(): Promise<string | null> {
    const { currentLayout, installedLayouts } = await this.readLayouts();
    const installedLanguages = new Set(installedLayouts.map(findLanguageCode));

    return installedLanguages.size > 1 ? findLanguageCode(currentLayout) : null;
  }
}
