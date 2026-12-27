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
import { LibrarySearch } from './library-search';
import type { SearchResult } from './note-search';

const pathSeparator = ' › ';

/** How far the keys move the selection. */
const selectionOffsets: Partial<Record<string, number>> = {
  ArrowUp: -1,
  ArrowDown: 1,
  PageUp: -8,
  PageDown: 8,
};

/** In pixels. More results are added before the user reaches the end. */
const distanceToAddResults = 400;

/** The search field with results. The field has the focus all the time. */
@Component({
  selector: 'app-search-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, ModalDialog],
  templateUrl: './search-dialog.html',
  styleUrl: './search-dialog.css',
})
export class SearchDialog {
  /** The found note is selected, and the user wants to work with it. */
  readonly resultOpened = output();
  /** The user goes back to what was there before. */
  readonly cancelled = output();

  private readonly librarySearch = inject(LibrarySearch);
  private readonly queryInput = viewChild<ElementRef<HTMLInputElement>>('queryInput');
  private readonly resultList = viewChild<ElementRef<HTMLElement>>('resultList');

  private isDismissed = false;

  protected readonly isOpen = this.librarySearch.isOpen;
  protected readonly query = this.librarySearch.query;
  protected readonly results = this.librarySearch.results;
  protected readonly selectedIndex = this.librarySearch.selectedIndex;

  protected readonly statusText = computed(() => {
    const count = this.results().length;

    if (this.librarySearch.isQueryEmpty()) {
      return 'Finds text and names of notes in all books';
    }

    if (count === 0) {
      return 'Nothing found';
    }

    if (this.librarySearch.hasMore()) {
      return `More than ${count} results`;
    }

    return count === 1 ? '1 result' : `${count} results`;
  });

  constructor() {
    // The previous query is replaced by typing.
    afterRenderEffect(() => this.queryInput()?.nativeElement.select());

    afterRenderEffect(() => {
      this.query();
      const selectedIndex = this.selectedIndex();
      const resultList = this.resultList()?.nativeElement;

      if (selectedIndex > 0) {
        resultList
          ?.querySelector(`#${this.getResultId(selectedIndex)}`)
          ?.scrollIntoView({ block: 'nearest' });
      } else if (resultList) {
        resultList.scrollTop = 0;
      }
    });
  }

  protected getResultId(index: number): string {
    return `search-result-${index}`;
  }

  /** Whether the result is the first one in the text of its note. */
  protected startsNote(index: number): boolean {
    const result = this.results()[index];
    const previousResult = this.results()[index - 1];

    return (
      result?.kind === 'node' &&
      (previousResult?.kind !== 'node' || previousResult.note !== result.note)
    );
  }

  /** The book and the notes above the found one. */
  protected getNotePath({ note }: SearchResult): string {
    return this.joinPath([note.bookName, ...note.parentNames]);
  }

  protected joinPath(names: readonly string[]): string {
    return names.join(pathSeparator);
  }

  protected setQuery(query: string): void {
    this.librarySearch.setQuery(query);
  }

  protected handleKeyDown(event: KeyboardEvent): void {
    const { key, isComposing, ctrlKey, altKey, shiftKey, metaKey } = event;

    if (isComposing || altKey || shiftKey || metaKey || (ctrlKey && key !== 'Enter')) {
      return;
    }

    const selectionOffset = selectionOffsets[key];

    if (selectionOffset) {
      event.preventDefault();
      this.librarySearch.moveSelection(selectionOffset);
    } else if (key === 'Enter') {
      event.preventDefault();
      this.openResult(this.selectedIndex(), ctrlKey);
    } else if (key === 'Escape') {
      event.preventDefault();
      this.cancel();
    }
  }

  /** The middle button does the same as a click with Ctrl, like everywhere. */
  protected openInOwnTab(event: MouseEvent, index: number): void {
    if (event.button === 1) {
      this.openResult(index, true);
    }
  }

  protected openResult(index: number, isInOwnTab: boolean): void {
    this.librarySearch.openResult(index, isInOwnTab);

    if (!this.isOpen()) {
      this.resultOpened.emit();
    }
  }

  protected showMoreAtEnd(): void {
    const resultList = this.resultList()?.nativeElement;

    if (
      resultList &&
      resultList.scrollTop + resultList.clientHeight >
        resultList.scrollHeight - distanceToAddResults
    ) {
      this.librarySearch.showMore();
    }
  }

  /** The browser is closing the dialog by itself, for example after a click outside it. */
  protected handleToggle(event: ToggleEvent): void {
    if (event.newState === 'closed' && this.isOpen()) {
      this.isDismissed = true;
      this.librarySearch.close();
    }
  }

  /** Comes a moment after every closing. The search may be open again by then. */
  protected finishDismissal(): void {
    if (this.isDismissed && !this.isOpen()) {
      this.cancelled.emit();
    }

    this.isDismissed = false;
  }

  /** The next key may already be waiting, so the focus must return at once. */
  private cancel(): void {
    this.librarySearch.close();
    this.cancelled.emit();
  }
}
