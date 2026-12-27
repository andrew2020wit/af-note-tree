import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';

import { Icon } from '../icon/icon';
import { LibraryState } from '../library/library-state';
import { CurrentNote } from '../note-editor/current-note';
import { FullSave } from '../saving/full-save';
import { UnsavedChanges } from '../saving/unsaved-changes';
import { LibrarySearch } from '../search/library-search';
import { SettingsState } from '../settings/settings-state';
import { NoteTreeState } from './note-tree-state';

@Component({
  selector: 'app-note-tree-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  templateUrl: './note-tree-toolbar.html',
  styleUrl: './note-tree-toolbar.css',
})
export class NoteTreeToolbar {
  /** The note looks different, and the user goes on working with it. */
  readonly noteChanged = output();
  readonly settingsOpened = output();

  private readonly libraryState = inject(LibraryState);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly currentNote = inject(CurrentNote).note;
  private readonly fullSave = inject(FullSave);
  private readonly settingsState = inject(SettingsState);
  private readonly librarySearch = inject(LibrarySearch);

  protected readonly libraryPath = computed(() => this.libraryState.folderPath() ?? '');
  /** The last part of the path, or the whole path when the library is a drive. */
  protected readonly libraryName = computed(
    () => /[^\\/]+(?=[\\/]*$)/.exec(this.libraryPath())?.[0] ?? this.libraryPath(),
  );

  protected readonly isSaving = this.fullSave.isSaving;
  protected readonly hasUnsavedChanges = inject(UnsavedChanges).hasChanges;

  protected readonly canChangeSelection = this.noteTreeState.canChangeSelection;
  protected readonly isNoteSelected = computed(() => this.noteTreeState.selectedNote() !== null);
  protected readonly isFocusModeOn = computed(
    () => this.settingsState.settings().isFocusModeEnabled,
  );
  protected readonly canUndo = computed(() => this.currentNote()?.canUndo() ?? false);
  protected readonly canRedo = computed(() => this.currentNote()?.canRedo() ?? false);

  protected save(): void {
    void this.fullSave.save();
  }

  protected openSearch(): void {
    this.librarySearch.open();
  }

  protected toggleFocusMode(): void {
    void this.settingsState.toggleFocusMode();
    this.noteChanged.emit();
  }

  protected createBook(): void {
    void this.noteTreeState.createBook();
  }

  protected createNote(isNested: boolean): void {
    void this.noteTreeState.createNote(isNested);
  }

  protected rename(): void {
    this.noteTreeState.startRename();
  }

  protected delete(): void {
    void this.noteTreeState.deleteSelection();
  }

  protected undo(): void {
    this.currentNote()?.undo();
    this.noteChanged.emit();
  }

  protected redo(): void {
    this.currentNote()?.redo();
    this.noteChanged.emit();
  }
}
