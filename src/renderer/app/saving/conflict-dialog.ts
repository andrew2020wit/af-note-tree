import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
} from '@angular/core';

import { ModalDialog } from '../modal/modal-dialog';
import { normalizeNoteText } from '../note-editor/open-note';
import { ConflictResolver } from './conflict-resolver';
import { type NoteConflict, NoteConflicts, type NoteConflictKind } from './note-conflicts';
import { compareTexts } from './text-comparison';

interface ConflictTexts {
  title: string;
  explanation: string;
  memoryLabel: string;
  diskLabel: string;
}

const conflictTexts: Record<NoteConflictKind, (noteName: string) => ConflictTexts> = {
  changed: (noteName) => ({
    title: `Which version of “${noteName}” do you want to keep?`,
    explanation:
      'Another program has changed the file of this note, and your last changes are not on disk yet. The other version will be lost.',
    memoryLabel: 'Keep my version',
    diskLabel: 'Keep the version on disk',
  }),
  missing: (noteName) => ({
    title: `The file of “${noteName}” has disappeared`,
    explanation:
      'It was deleted or moved outside the application, and your last changes are not on disk yet.',
    memoryLabel: 'Write my version',
    diskLabel: 'Discard my version',
  }),
  deleted: (noteName) => ({
    title: `“${noteName}” was deleted outside the application`,
    explanation:
      'Your last changes of this note are not on disk yet. A restored note is placed at the end of its book.',
    memoryLabel: 'Restore the note',
    diskLabel: 'Discard my version',
  }),
  unreadable: (noteName) => ({
    title: `The file of “${noteName}” cannot be read any more`,
    explanation:
      'It is not valid UTF-8 text now, so it will not be changed. Your version can be saved as a new note.',
    memoryLabel: 'Save as a new note',
    diskLabel: 'Discard my version',
  }),
};

/** Protects from a click that was meant for something else, such as the previous question. */
const choiceDelayMilliseconds = 500;

/**
 * Asks which version of a note to keep. It may appear while the user is typing, so no button
 * has the focus at first: a key press must not choose anything by accident.
 */
@Component({
  selector: 'app-conflict-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalDialog],
  templateUrl: './conflict-dialog.html',
  styleUrl: './conflict-dialog.css',
})
export class ConflictDialog {
  private readonly noteConflicts = inject(NoteConflicts);
  private readonly conflictResolver = inject(ConflictResolver);

  /** Reading the files again must not count as another question. */
  protected readonly conflict = computed(() => this.noteConflicts.conflicts()[0] ?? null, {
    equal: isSameConflict,
  });
  protected readonly isOpen = computed(() => this.conflict() !== null);
  /** The question that has been on the screen long enough to be noticed. */
  private readonly noticedConflict = signal<NoteConflict | null>(null);
  protected readonly canChoose = computed(
    () => this.noticedConflict() === this.conflict() && !this.conflictResolver.isBusy(),
  );

  protected readonly texts = computed(() => {
    const conflict = this.conflict();

    return conflict && conflictTexts[conflict.kind](conflict.names.noteName);
  });

  protected readonly versions = computed(() => {
    const conflict = this.conflict();

    if (!conflict) {
      return [];
    }

    const { note, diskText } = conflict;
    // Without a file there is nothing to compare with, so nothing is marked.
    const otherText = diskText === null ? note.text() : normalizeNoteText(diskText);
    const { firstLines, secondLines } = compareTexts(note.text(), otherText);
    const memoryVersion = { label: 'My version', lines: firstLines };

    return diskText === null
      ? [memoryVersion]
      : [memoryVersion, { label: 'On disk', lines: secondLines }];
  });

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);

    effect((onCleanup) => {
      const conflict = this.conflict();
      const timeoutId = setTimeout(
        () => this.noticedConflict.set(conflict),
        choiceDelayMilliseconds,
      );
      this.noticedConflict.set(null);
      onCleanup(() => clearTimeout(timeoutId));
    });

    afterRenderEffect(() => {
      this.versions();

      for (const versionElement of nativeElement.querySelectorAll('.lines')) {
        versionElement.querySelector('.different')?.scrollIntoView({ block: 'center' });
      }
    });
  }

  protected keepMemoryVersion(): void {
    const conflict = this.conflict();

    if (conflict) {
      void this.conflictResolver.keepMemoryVersion(conflict);
    }
  }

  protected keepDiskVersion(): void {
    const conflict = this.conflict();

    if (conflict) {
      this.conflictResolver.keepDiskVersion(conflict);
    }
  }
}

function isSameConflict(first: NoteConflict | null, second: NoteConflict | null): boolean {
  return (
    first?.note === second?.note &&
    first?.kind === second?.kind &&
    first?.diskText === second?.diskText
  );
}
