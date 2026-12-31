import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';

import { Icon } from '../icon/icon';
import { ModalDialog } from '../modal/modal-dialog';
import type { SearchResult } from '../search/note-search';
import { NoteLinks } from './note-links';

/** How far the keys move the selection. */
const selectionOffsets: Partial<Record<string, number>> = {
  ArrowUp: -1,
  ArrowDown: 1,
  PageUp: -8,
  PageDown: 8,
};

/** Asks which note a link has to lead to. The field has the focus all the time. */
@Component({
  selector: 'app-note-chooser',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, ModalDialog],
  templateUrl: './note-chooser.html',
  // It looks and works like the search.
  styleUrl: '../search/search-dialog.css',
})
export class NoteChooser {
  /** The user goes back to the text, with a link or without it. */
  readonly closed = output();

  private readonly noteLinks = inject(NoteLinks);
  private readonly queryInput = viewChild<ElementRef<HTMLInputElement>>('queryInput');
  private readonly noteList = viewChild<ElementRef<HTMLElement>>('noteList');
  private isDismissed = false;

  protected readonly isOpen = this.noteLinks.isChoosing;
  protected readonly query = this.noteLinks.query;
  protected readonly results = this.noteLinks.results;
  protected readonly selectedIndex = this.noteLinks.selectedIndex;

  protected readonly statusText = computed(() => {
    const count = this.results().length;

    if (count === 0) {
      return this.query().trim() === '' ? 'The book has no other notes' : 'Nothing found';
    }

    return count === 1 ? '1 note' : `${count} notes`;
  });

  constructor() {
    afterRenderEffect(() => {
      this.results();
      this.noteList()
        ?.nativeElement.querySelector(`#${this.getResultId(this.selectedIndex())}`)
        ?.scrollIntoView({ block: 'nearest' });
    });

    // The selected text of the note is replaced by typing.
    afterRenderEffect(() => {
      this.queryInput()?.nativeElement.focus();
      this.queryInput()?.nativeElement.select();
    });
  }

  protected getResultId(index: number): string {
    return `linked-note-${index}`;
  }

  /** The notes above it. */
  protected getNotePath({ note }: SearchResult): string {
    return note.parentNames.join(' › ');
  }

  protected setQuery(query: string): void {
    this.noteLinks.setQuery(query);
  }

  protected clearQuery(): void {
    this.noteLinks.setQuery('');
    this.queryInput()?.nativeElement.focus();
  }

  protected handleKeyDown(event: KeyboardEvent): void {
    const { key, isComposing, ctrlKey, altKey, shiftKey, metaKey } = event;

    if (isComposing || ctrlKey || altKey || shiftKey || metaKey) {
      return;
    }

    const selectionOffset = selectionOffsets[key];

    if (selectionOffset) {
      event.preventDefault();
      this.noteLinks.moveSelection(selectionOffset);
    } else if (key === 'Enter') {
      event.preventDefault();
      this.choose(this.selectedIndex());
    } else if (key === 'Escape') {
      event.preventDefault();
      this.noteLinks.stopChoosing();
      this.closed.emit();
    }
  }

  protected choose(index: number): void {
    this.noteLinks.choose(index);

    if (!this.isOpen()) {
      this.closed.emit();
    }
  }

  /** The browser is closing the dialog by itself, for example after a click outside it. */
  protected handleToggle(event: ToggleEvent): void {
    if (event.newState === 'closed' && this.isOpen()) {
      this.isDismissed = true;
      this.noteLinks.stopChoosing();
    }
  }

  /** Comes a moment after every closing. The dialog may be open again by then. */
  protected finishDismissal(): void {
    if (this.isDismissed && !this.isOpen()) {
      this.closed.emit();
    }

    this.isDismissed = false;
  }
}
