/** What `WindowClosing` needs from the window. */
export interface ClosableWindow {
  /** Asks the page to write all notes and to confirm closing. */
  requestClose(): void;
  /** Closes in the usual way, which gives the page its last events. */
  close(): void;
  /** Closes without asking the page, which may not respond. */
  destroy(): void;
  /** The question disappears when the signal is aborted. */
  askAboutHungPage(abortSignal: AbortSignal): Promise<'wait' | 'close'>;
}

const answerTimeoutMilliseconds = 5000;

/**
 * Keeps the window open until its page has written all notes. The page talks to the user about
 * problems by itself. Only when it does not respond at all, the question is asked here, so that
 * the window can always be closed.
 */
export class WindowClosing {
  private window: ClosableWindow | null = null;
  private isPageReady = false;
  private hasUnwrittenTextValue = false;
  private isConfirmed = false;
  private timeoutId: NodeJS.Timeout | undefined;
  private questionAbortController: AbortController | null = null;

  /** Whether the page has text that is not on disk. */
  get hasUnwrittenText(): boolean {
    return this.hasUnwrittenTextValue;
  }

  attachWindow(window: ClosableWindow): void {
    this.window = window;
  }

  /** The page calls this on its start and after every change of the value. */
  setHasUnwrittenText(hasUnwrittenText: boolean): void {
    this.isPageReady = true;
    this.hasUnwrittenTextValue = hasUnwrittenText;
  }

  /** The page is gone, for example after a crash. Another one may be loaded later. */
  detachPage(): void {
    this.isPageReady = false;
    this.hasUnwrittenTextValue = false;
    this.acknowledge();
  }

  /** Returns whether the window may close now. */
  handleClose(): boolean {
    if (this.isConfirmed || !this.isPageReady) {
      return true;
    }

    this.window?.requestClose();
    this.waitForAnswer();

    return false;
  }

  /** The page has received the request and takes care of the rest. */
  acknowledge(): void {
    clearTimeout(this.timeoutId);
    this.timeoutId = undefined;
    this.questionAbortController?.abort();
  }

  /** All notes are on disk, or the user does not want to save them. */
  confirm(): void {
    this.acknowledge();
    this.isConfirmed = true;
    this.window?.close();
  }

  private waitForAnswer(): void {
    if (this.timeoutId === undefined && !this.questionAbortController) {
      this.timeoutId = setTimeout(() => void this.askUser(), answerTimeoutMilliseconds);
    }
  }

  private async askUser(): Promise<void> {
    this.timeoutId = undefined;
    const abortController = new AbortController();
    this.questionAbortController = abortController;
    const answer = await this.window?.askAboutHungPage(abortController.signal);
    this.questionAbortController = null;

    if (abortController.signal.aborted) {
      return;
    }

    if (answer === 'close') {
      this.isConfirmed = true;
      this.window?.destroy();
    } else {
      this.waitForAnswer();
    }
  }
}
