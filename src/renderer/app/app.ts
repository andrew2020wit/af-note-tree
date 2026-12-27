import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { ClosingDialog } from './closing/closing-dialog';
import { WindowClosing } from './closing/window-closing';
import { ConfirmationDialog } from './confirmation/confirmation-dialog';
import { LibraryChange } from './library/library-change';
import { LibraryOpener } from './library/library-opener';
import { NoticeList } from './notices/notice-list';
import { Autosave } from './saving/autosave';
import { ConflictDialog } from './saving/conflict-dialog';
import { LibraryRefresher } from './saving/library-refresher';
import { StartScreen } from './start/start-screen';
import { Workspace } from './workspace/workspace';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ClosingDialog, ConfirmationDialog, ConflictDialog, NoticeList, StartScreen, Workspace],
  template: `
    @if (openingState().status === 'opened') {
      <app-workspace [inert]="isLocked()" />
    } @else {
      <app-start-screen />
    }

    <app-confirmation-dialog />
    <app-conflict-dialog />
    <app-closing-dialog />
    <app-notice-list />
  `,
})
export class App {
  private readonly libraryOpener = inject(LibraryOpener);

  protected readonly openingState = this.libraryOpener.openingState;
  private readonly isClosing = inject(WindowClosing).isClosing;
  private readonly isLibraryChanging = inject(LibraryChange).isActive;
  /** Nothing can be changed at these moments. */
  protected readonly isLocked = computed(() => this.isClosing() || this.isLibraryChanging());

  constructor() {
    // They work by themselves while the application is open.
    inject(Autosave);
    inject(LibraryRefresher);
    void this.libraryOpener.start();
  }
}
