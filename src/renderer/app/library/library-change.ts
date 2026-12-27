import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';

import type { OpenLibraryResult } from '../../../shared/library';
import { APPLICATION_BRIDGE } from '../application-bridge.token';
import { Confirmation } from '../confirmation/confirmation';
import { OpenNotes } from '../note-editor/open-notes';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { Notices } from '../notices/notices';
import { FullSave } from '../saving/full-save';
import { NoteWriter } from '../saving/note-writer';
import { UnsavedChanges } from '../saving/unsaved-changes';
import { LibrarySearch } from '../search/library-search';
import { SettingsState } from '../settings/settings-state';
import { NoteTabs } from '../tabs/note-tabs';
import { finishTextInput } from '../text-input';
import { LibraryState } from './library-state';

const noticeTopic = 'libraryChange';
const unchangedText = 'The library was not changed';

/**
 * Opens another library while one is open. Nothing of the old one may be lost, and nothing of
 * it may get into the new one, so nothing can be edited until this is finished. If anything
 * goes wrong, the old library stays open.
 */
@Injectable({ providedIn: 'root' })
export class LibraryChange {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly document = inject(DOCUMENT);
  private readonly confirmation = inject(Confirmation);
  private readonly fullSave = inject(FullSave);
  private readonly librarySearch = inject(LibrarySearch);
  private readonly libraryState = inject(LibraryState);
  private readonly noteTabs = inject(NoteTabs);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly noteWriter = inject(NoteWriter);
  private readonly notices = inject(Notices);
  private readonly openNotes = inject(OpenNotes);
  private readonly settingsState = inject(SettingsState);
  private readonly unsavedChanges = inject(UnsavedChanges);
  private readonly stepSignal = signal<'choosing' | 'opening' | null>(null);

  /** The user must not change anything meanwhile. */
  readonly isActive = computed(() => this.stepSignal() !== null);
  readonly isOpening = computed(() => this.stepSignal() === 'opening');

  /** Never rejects. */
  async chooseFolder(): Promise<void> {
    if (this.isActive()) {
      return;
    }

    this.notices.resolve(noticeTopic);
    this.stepSignal.set('choosing');

    try {
      const folderPath = await this.applicationBridge.chooseLibraryFolder();

      if (folderPath !== null && folderPath !== this.libraryState.folderPath()) {
        this.stepSignal.set('opening');
        await this.openFolder(folderPath);
      }
    } catch (error) {
      this.notices.report(noticeTopic, `${unchangedText}.`, error);
    } finally {
      this.stepSignal.set(null);
    }
  }

  private async openFolder(folderPath: string): Promise<void> {
    if (!(await this.finishWork())) {
      this.notices.report(
        noticeTopic,
        `${unchangedText}, because some changes in the current one could not be written to disk.`,
      );
      return;
    }

    let result = await this.applicationBridge.openLibrary(folderPath, false);

    if (result.status === 'confirmationRequired' && (await this.confirmFolder(folderPath))) {
      result = await this.applicationBridge.openLibrary(folderPath, true);
    }

    if (result.status === 'folderMissing') {
      this.notices.report(
        noticeTopic,
        `${unchangedText}, because the folder ${folderPath} was not found.`,
      );
    } else if (result.status === 'opened') {
      this.replaceLibrary(result);
      await this.settingsState.change({ libraryPath: folderPath });
    }
  }

  /** Returns whether everything of the current library is on disk, and nothing goes on in it. */
  private async finishWork(): Promise<boolean> {
    finishTextInput(this.document);
    await this.noteTreeState.waitForPendingActions();
    await this.fullSave.waitUntilFinished();
    const isEverythingWritten = await this.noteWriter.writeEverythingFinally();

    return isEverythingWritten && this.noteTreeState.findUnwrittenName() === null;
  }

  private confirmFolder(folderPath: string): Promise<boolean> {
    return this.confirmation.ask({
      title: 'This folder has other files',
      text: `There are no books in ${folderPath}, but it is not empty. If you use it as a library, a full save will add all its files to the git history.`,
      confirmLabel: 'Use this folder',
      isDestructive: false,
    });
  }

  /** In one step: keys of notes are the same in a copy of a library. */
  private replaceLibrary({ library }: Extract<OpenLibraryResult, { status: 'opened' }>): void {
    this.openNotes.clear();
    this.unsavedChanges.clear();
    this.librarySearch.clear();
    this.libraryState.setLibrary(library);
    this.noteTabs.restore();

    for (const topic of ['reading', 'saving', 'writing']) {
      this.notices.resolve(topic);
    }
  }
}
