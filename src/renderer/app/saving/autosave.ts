import { DestroyRef, DOCUMENT, effect, inject, Injectable, untracked } from '@angular/core';

import { OpenNotes } from '../note-editor/open-notes';
import { SettingsState } from '../settings/settings-state';
import { NoteWriter } from './note-writer';

/** Continuous typing cannot postpone writing for longer, unless the setting itself is longer. */
const longestDelayMilliseconds = 5000;
const retryDelayMilliseconds = 5000;

/**
 * Writes changed notes after a pause in typing, when the window loses the focus, and again
 * after a failure.
 */
@Injectable({ providedIn: 'root' })
export class Autosave {
  private readonly openNotes = inject(OpenNotes);
  private readonly noteWriter = inject(NoteWriter);
  private readonly settings = inject(SettingsState).settings;
  private timeoutId: ReturnType<typeof setTimeout> | undefined;
  private retryTimeoutId: ReturnType<typeof setTimeout> | undefined;
  /** Time of the first change since the last write. */
  private firstChangeTime: number | null = null;

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    const write = (): void => void this.write();
    window?.addEventListener('blur', write);

    effect(() => {
      const changedNotes = this.openNotes.changedNotes();
      const { autosaveDelayMilliseconds } = this.settings();

      for (const note of changedNotes) {
        // Every change of the text starts the delay again.
        note.text();
      }

      untracked(() => {
        if (changedNotes.length > 0) {
          this.schedule(autosaveDelayMilliseconds);
        } else {
          this.cancel();
        }
      });
    });

    inject(DestroyRef).onDestroy(() => {
      window?.removeEventListener('blur', write);
      this.cancel();
      clearTimeout(this.retryTimeoutId);
    });
  }

  private schedule(delayMilliseconds: number): void {
    const now = Date.now();
    this.firstChangeTime ??= now;
    const deadline = this.firstChangeTime + Math.max(delayMilliseconds, longestDelayMilliseconds);
    clearTimeout(this.timeoutId);
    this.timeoutId = setTimeout(
      () => void this.write(),
      Math.max(0, Math.min(delayMilliseconds, deadline - now)),
    );
  }

  private cancel(): void {
    clearTimeout(this.timeoutId);
    this.firstChangeTime = null;
  }

  private async write(): Promise<void> {
    this.cancel();
    clearTimeout(this.retryTimeoutId);
    await this.noteWriter.writeAll();

    if (this.noteWriter.failedNotes().length > 0) {
      clearTimeout(this.retryTimeoutId);
      this.retryTimeoutId = setTimeout(() => void this.write(), retryDelayMilliseconds);
    }
  }
}
