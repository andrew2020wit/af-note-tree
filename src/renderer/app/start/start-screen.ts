import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { Icon } from '../icon/icon';
import { FolderPath } from '../library/folder-path';
import { LibraryOpener } from '../library/library-opener';

/** Shown until a library is open. */
@Component({
  selector: 'app-start-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FolderPath, Icon],
  templateUrl: './start-screen.html',
  styleUrl: './start-screen.css',
})
export class StartScreen {
  private readonly libraryOpener = inject(LibraryOpener);

  protected readonly openingState = this.libraryOpener.openingState;

  protected chooseFolder(): void {
    void this.libraryOpener.chooseFolder();
  }

  protected openFolder(folderPath: string, isForeignFolderConfirmed: boolean): void {
    void this.libraryOpener.openFolder(folderPath, isForeignFolderConfirmed);
  }
}
