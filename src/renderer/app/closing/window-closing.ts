import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';

import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { Confirmation } from '../confirmation/confirmation';
import { LibraryState } from '../library/library-state';
import { OpenNotes } from '../note-editor/open-notes';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { NoteConflicts } from '../saving/note-conflicts';
import { NoteWriter } from '../saving/note-writer';
import { finishTextInput } from '../text-input';

/** What would be lost if the window closed now. */
export interface ClosingProblem {
  subject: string;
  details: string;
}

export type ClosingState =
  | { status: 'idle' }
  | { status: 'saving'; isSlow: boolean }
  | { status: 'failed'; problems: ClosingProblem[] };

/** Writing usually takes a few milliseconds, so a message would only flash on the screen. */
const slowSavingDelayMilliseconds = 1000;

/**
 * Closes the window only after everything is on disk. When this is not possible or takes long,
 * the user decides what to do.
 */
@Injectable({ providedIn: 'root' })
export class WindowClosing {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly document = inject(DOCUMENT);
  private readonly confirmation = inject(Confirmation);
  private readonly libraryState = inject(LibraryState);
  private readonly openNotes = inject(OpenNotes);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly noteConflicts = inject(NoteConflicts);
  private readonly noteWriter = inject(NoteWriter);
  private readonly closingStateSignal = signal<ClosingState>({ status: 'idle' });
  private slowSavingTimeoutId: ReturnType<typeof setTimeout> | undefined;
  /** Belongs to the current attempt. An abandoned attempt must not close the window. */
  private attemptNumber = 0;

  readonly closingState = this.closingStateSignal.asReadonly();
  /** Nothing can be changed while the window is closing. */
  readonly isClosing = computed(() => this.closingState().status !== 'idle');

  constructor() {
    this.applicationBridge.onCloseRequested(() => void this.close());

    effect(() => {
      const hasUnwrittenText = this.openNotes.changedNotes().length > 0;
      untracked(() => {
        this.applicationBridge.setHasUnwrittenText(hasUnwrittenText).catch(console.error);
      });
    });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.slowSavingTimeoutId));
  }

  async close(): Promise<void> {
    this.applicationBridge.acknowledgeCloseRequest().catch(console.error);

    if (this.isClosing()) {
      return;
    }

    this.confirmation.answer(false);
    finishTextInput(this.document);
    await this.saveAndClose();
  }

  async retry(): Promise<void> {
    const unwrittenName = this.noteTreeState.findUnwrittenName();

    if (unwrittenName !== null) {
      void this.noteTreeState.finishRename(unwrittenName);
    }

    await this.saveAndClose();
  }

  /** The window stays open. Changes are still in memory, and autosave goes on. */
  stay(): void {
    this.attemptNumber++;
    clearTimeout(this.slowSavingTimeoutId);
    this.closingStateSignal.set({ status: 'idle' });
  }

  closeWithoutSaving(): void {
    this.attemptNumber++;
    this.applicationBridge.closeWindow().catch(console.error);
  }

  private async saveAndClose(): Promise<void> {
    this.attemptNumber++;
    const { attemptNumber } = this;
    this.closingStateSignal.set({ status: 'saving', isSlow: false });
    this.slowSavingTimeoutId = setTimeout(
      () => this.closingStateSignal.set({ status: 'saving', isSlow: true }),
      slowSavingDelayMilliseconds,
    );

    await this.noteTreeState.waitForPendingActions();
    await this.noteWriter.writeEverythingFinally();

    if (attemptNumber !== this.attemptNumber) {
      return;
    }

    clearTimeout(this.slowSavingTimeoutId);
    const problems = this.findProblems();

    if (problems.length === 0) {
      this.applicationBridge.closeWindow().catch(console.error);
    } else {
      this.closingStateSignal.set({ status: 'failed', problems });
    }
  }

  private findProblems(): ClosingProblem[] {
    const problems = this.openNotes.changedNotes().map((note) => {
      const { bookName, noteName } = this.libraryState.findNoteNames(note.reference);

      return {
        subject: `The note “${noteName}” in the book “${bookName}”`,
        details: this.noteWriter.getFailure(note),
      };
    });
    const unwrittenName = this.noteTreeState.findUnwrittenName();

    return unwrittenName === null
      ? problems
      : [...problems, { subject: `The new name “${unwrittenName}”`, details: '' }];
  }
}
