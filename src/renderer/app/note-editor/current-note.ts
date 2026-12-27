import { computed, effect, inject, Injectable, untracked } from '@angular/core';

import { LibraryState } from '../library/library-state';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { ActiveNodeMemory } from './active-node-memory';
import { OpenNotes } from './open-notes';

/** The note in the main area: the one selected in the left panel. */
@Injectable({ providedIn: 'root' })
export class CurrentNote {
  private readonly libraryState = inject(LibraryState);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly openNotes = inject(OpenNotes);
  private readonly activeNodeMemory = inject(ActiveNodeMemory);

  private readonly availableReference = computed(() => {
    const reference = this.noteTreeState.selectedNote();
    const content = reference && this.libraryState.getNoteContent(reference);

    return content?.status === 'available' ? reference : null;
  });

  /**
   * `null` when a book is selected, or when the file of the note cannot be read. Text that is
   * not on disk is shown in any case.
   */
  readonly note = computed(() => {
    const reference = this.noteTreeState.selectedNote();
    const note = reference && this.openNotes.find(reference);

    return note && (this.availableReference() || note.isChanged()) ? note : null;
  });

  constructor() {
    effect(() => {
      const reference = this.availableReference();

      if (reference) {
        // The file may be read again while its note is open. New text is taken when the note
        // has no changes, also when they were undone after that.
        this.libraryState.getNoteContent(reference);
        this.openNotes.find(reference)?.isChanged();
        untracked(() => this.openNotes.open(reference));
      }
    });

    effect(() => {
      const note = this.note();

      if (note) {
        const nodeIndex = note.rememberedNodeIndex();
        untracked(() => this.activeNodeMemory.set(note.key, nodeIndex));
      }
    });
  }
}
