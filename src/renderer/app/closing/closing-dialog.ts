import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { ModalDialog } from '../modal/modal-dialog';
import { NoteConflicts } from '../saving/note-conflicts';
import { WindowClosing } from './window-closing';

const shownProblemCount = 5;

/** Shown when the window cannot close at once. */
@Component({
  selector: 'app-closing-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalDialog],
  templateUrl: './closing-dialog.html',
  styleUrl: './closing-dialog.css',
})
export class ClosingDialog {
  private readonly windowClosing = inject(WindowClosing);
  private readonly noteConflicts = inject(NoteConflicts);

  protected readonly problems = computed(() => {
    const closingState = this.windowClosing.closingState();

    return closingState.status === 'failed' ? closingState.problems : [];
  });
  protected readonly shownProblems = computed(() => this.problems().slice(0, shownProblemCount));
  protected readonly hiddenProblemCount = computed(
    () => this.problems().length - this.shownProblems().length,
  );

  protected readonly isSlow = computed(() => {
    const closingState = this.windowClosing.closingState();

    return (
      closingState.status === 'saving' &&
      closingState.isSlow &&
      // The user is answering another question.
      this.noteConflicts.conflicts().length === 0
    );
  });

  protected readonly isOpen = computed(() => this.isSlow() || this.problems().length > 0);

  protected retry(): void {
    void this.windowClosing.retry();
  }

  protected stay(): void {
    this.windowClosing.stay();
  }

  protected closeWithoutSaving(): void {
    this.windowClosing.closeWithoutSaving();
  }
}
