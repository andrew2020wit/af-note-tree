import { Injectable, signal } from '@angular/core';

export interface Notice {
  id: number;
  /** The problem that the notice is about, when it can end by itself. */
  topic?: string;
  text: string;
}

/** Problems shown to the user until they are dismissed. */
@Injectable({ providedIn: 'root' })
export class Notices {
  private readonly noticesSignal = signal<readonly Notice[]>([]);
  private lastNoticeId = 0;
  /** Current text of each topic, also when the user has closed the notice. */
  private readonly topicTexts = new Map<string, string>();

  readonly notices = this.noticesSignal.asReadonly();

  /** The error, when given, is added to the text as an explanation. */
  show(text: string, error?: unknown): void {
    const fullText = error === undefined ? text : `${text} ${describeError(error)}`;

    if (this.noticesSignal().some((notice) => notice.text === fullText)) {
      return;
    }

    this.lastNoticeId++;
    this.noticesSignal.update((notices) => [...notices, { id: this.lastNoticeId, text: fullText }]);
  }

  /**
   * Shows a problem that is checked again and again. The notice replaces the previous one of
   * the topic. A closed notice does not come back until its text changes.
   */
  report(topic: string, text: string, error?: unknown): void {
    const fullText = error === undefined ? text : `${text} ${describeError(error)}`;

    if (this.topicTexts.get(topic) === fullText) {
      return;
    }

    this.resolve(topic);
    this.topicTexts.set(topic, fullText);
    this.lastNoticeId++;
    this.noticesSignal.update((notices) => [
      ...notices,
      { id: this.lastNoticeId, topic, text: fullText },
    ]);
  }

  /** The problem is over. */
  resolve(topic: string): void {
    if (this.topicTexts.delete(topic)) {
      this.noticesSignal.update((notices) => notices.filter((notice) => notice.topic !== topic));
    }
  }

  dismiss(noticeId: number): void {
    this.noticesSignal.update((notices) => notices.filter((notice) => notice.id !== noticeId));
  }
}

/** Electron adds a prefix with the channel name to errors of the main process. */
export function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  return message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
}
