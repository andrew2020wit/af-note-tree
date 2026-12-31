import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  viewChild,
} from '@angular/core';

import { flattenNotes } from '../../../shared/note-tree';
import { NoteAppearance } from '../appearance/note-appearance';
import { Icon } from '../icon/icon';
import { LibraryState } from '../library/library-state';
import { CurrentNote } from '../note-editor/current-note';
import { NoteEditorView } from '../note-editor/note-editor-view';
import { NoteTreeState } from '../note-tree/note-tree-state';
import type { TreeRowProblem } from '../note-tree/tree-rows';
import { SettingsState } from '../settings/settings-state';

const problemTexts: Record<TreeRowProblem, string> = {
  missingNote:
    'The file of this note does not exist. It may have been deleted or not copied. If the file comes back, the note will open again when you return to this window.',
  unreadableNote:
    'The file of this note is not valid UTF-8 text. It will not be changed, so you can repair it in another program.',
  missingBookFile:
    'This book has no book.json file with the names and order of its notes. The note files are still in the folder of the book.',
  invalidBookFile:
    'The book.json file of this book is damaged. It will not be changed, so you can repair it in another program.',
  newerFormatVersion:
    'This book was made by a newer version of the application. Update the application to open it.',
};

/** The main area: the editor of the selected note, or what there is to say about the selection. */
@Component({
  selector: 'app-note-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, NoteEditorView],
  templateUrl: './note-view.html',
  styleUrl: './note-view.css',
  host: {
    // The editor has its own surface, which is scrolled with the text.
    '[class.note-surface]': 'note() === null',
    '[class.with-picture]': 'pictureLayers() !== null',
    '[style.color-scheme]': 'colors().scheme',
    '[style.--note-text]': 'colors().text',
    '[style.--note-background]': 'colors().background',
    '[style.--note-surface]': 'colors().surface',
    '[style.--note-cursor]': 'colors().cursor',
    '[style.--note-link]': 'colors().link',
    '[style.--note-picture]': 'pictureLayers()',
    '[style.--note-font-size.px]': 'fontSize()',
  },
})
export class NoteView {
  private readonly libraryState = inject(LibraryState);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly applicationRef = inject(ApplicationRef);
  private readonly scrollArea = viewChild<ElementRef<HTMLElement>>('scrollArea');
  private readonly noteEditorView = viewChild(NoteEditorView);

  private readonly noteAppearance = inject(NoteAppearance);
  protected readonly colors = this.noteAppearance.colors;
  protected readonly pictureLayers = this.noteAppearance.pictureLayers;
  private readonly settings = inject(SettingsState).settings;
  protected readonly fontSize = computed(() => this.settings().fontSize);

  protected readonly row = this.noteTreeState.selectedRow;

  protected readonly note = inject(CurrentNote).note;

  /** Folder of the selected book, where the user can repair its files. */
  protected readonly bookFolderName = computed(() => this.row()?.bookId ?? '');

  protected readonly hasBooks = computed(() => this.libraryState.books().length > 0);

  protected readonly noteCountText = computed(() => {
    const row = this.row();
    const book = row && this.libraryState.findAvailableBook(row.bookId);

    const { length: count } = flattenNotes(book?.notes ?? []);

    switch (count) {
      case 0:
        return 'This book has no notes yet.';
      case 1:
        return '1 note';
      default:
        return `${count} notes`;
    }
  });

  protected getProblemText(problem: TreeRowProblem): string {
    return problemTexts[problem];
  }

  focus(): void {
    // The note may have been selected or changed just before this.
    this.applicationRef.tick();
    this.noteEditorView()?.focus();
    this.scrollArea()?.nativeElement.focus();
  }

  protected createBook(): void {
    void this.noteTreeState.createBook();
  }

  protected createNote(): void {
    void this.noteTreeState.createNote(false);
  }
}
