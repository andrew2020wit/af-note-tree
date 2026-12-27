/** Languages are ISO 639 codes such as `uk`. `null` means that the language is not known. */
export type KeyboardLanguageListener = (language: string | null) => void;

/** What the system knows about the keyboard layout. Every system needs its own source. */
export interface KeyboardLanguageSource {
  /** The listener is called when the window gets another layout. */
  onChange(listener: KeyboardLanguageListener): void;
  /** Finds the layout that was chosen before the window was opened. May take a while. */
  read(): Promise<string | null>;
}

/**
 * Tells the page the language of the keyboard. It is only a hint for the user, so no failure ever
 * gets out of here: the language just stays unknown.
 */
export class KeyboardLanguage {
  private source: KeyboardLanguageSource | null = null;
  private tellPage: KeyboardLanguageListener | null = null;
  /** `undefined` until the source has told anything. */
  private language: string | null | undefined;
  private reading: Promise<void> | null = null;
  private isPageWatching = false;

  /** Without a source for this system the language is never known. */
  attachWindow(source: KeyboardLanguageSource | null, tellPage: KeyboardLanguageListener): void {
    this.source = source;
    this.tellPage = tellPage;

    try {
      source?.onChange((language) => {
        this.language = language;
        this.tell();
      });
    } catch (error) {
      console.error(error);
    }
  }

  /** From now on the page is told the current language and every other one after it. */
  async watch(): Promise<void> {
    this.isPageWatching = true;

    if (this.language === undefined) {
      this.reading ??= this.read();
      await this.reading;
    }

    this.tell();
  }

  private async read(): Promise<void> {
    let language: string | null = null;

    try {
      language = (await this.source?.read()) ?? null;
    } catch (error) {
      console.error(error);
    }

    // The user may have switched the layout meanwhile. That is newer.
    if (this.language === undefined) {
      this.language = language;
    }
  }

  private tell(): void {
    if (!this.isPageWatching) {
      return;
    }

    try {
      this.tellPage?.(this.language ?? null);
    } catch (error) {
      console.error(error);
    }
  }
}
