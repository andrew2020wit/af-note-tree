import { inject, Injectable, signal } from '@angular/core';

import type { GitFailure, GitProblem } from '../../../shared/library';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { Notices } from '../notices/notices';
import { NoteWriter } from './note-writer';
import { UnsavedChanges } from './unsaved-changes';

const problemTexts: Record<GitProblem, string> = {
  gitMissing:
    'git was not found on this computer. Install git, start the application again, and save once more.',
  identityMissing:
    'git does not know who you are. Set your name and email with the commands “git config --global user.name” and “git config --global user.email”, and save once more.',
  detachedHead:
    'the library is not on a branch, for example because an old version is checked out. Switch to a branch in a git program, and save once more.',
  unresolvedConflicts:
    'the library has a merge with unresolved conflicts. Resolve them in a git program, and save once more.',
  gitError: 'git has reported an error.',
};

/** Writes the whole library to disk and commits it. */
@Injectable({ providedIn: 'root' })
export class FullSave {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly noteWriter = inject(NoteWriter);
  private readonly unsavedChanges = inject(UnsavedChanges);
  private readonly notices = inject(Notices);
  private readonly isSavingSignal = signal(false);
  private isRequestedAgain = false;
  private currentSave: Promise<void> = Promise.resolve();

  readonly isSaving = this.isSavingSignal.asReadonly();

  /** Never rejects. A request during saving leads to one more save after it. */
  async save(): Promise<void> {
    this.isRequestedAgain = true;

    if (!this.isSaving()) {
      this.currentSave = this.saveWhileRequested();
      await this.currentSave;
    }
  }

  async waitUntilFinished(): Promise<void> {
    await this.currentSave;
  }

  private async saveWhileRequested(): Promise<void> {
    this.isSavingSignal.set(true);

    try {
      while (this.isRequestedAgain) {
        this.isRequestedAgain = false;
        await this.saveOnce();
      }
    } finally {
      this.isSavingSignal.set(false);
    }
  }

  private async saveOnce(): Promise<void> {
    // The same problem must be shown again, even if the user has closed the last message.
    this.notices.resolve('saving');
    await this.noteTreeState.waitForPendingActions();

    if (!(await this.noteWriter.writeEverything())) {
      this.notices.report(
        'saving',
        'The library was not committed, because some notes could not be written to disk.',
      );
      return;
    }

    try {
      const result = await this.applicationBridge.saveLibrary();

      if (result.status === 'failed') {
        this.notices.report('saving', describeFailure(result));
      }
    } catch (error) {
      this.notices.report('saving', 'The library was not committed.', error);
    }

    await this.unsavedChanges.refresh();
  }
}

function describeFailure({ problem, details }: GitFailure): string {
  const text = `The notes are written to disk, but not committed: ${problemTexts[problem]}`;

  return problem === 'gitError' ? `${text} ${details}` : text;
}
