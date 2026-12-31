import {
  afterNextRender,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  viewChild,
} from '@angular/core';

import { leftPanelWidthLimits } from '../../../shared/settings';
import { WindowClosing } from '../closing/window-closing';
import { Confirmation } from '../confirmation/confirmation';
import { findDigit, isCommaKey, isLetterKey } from '../keyboard';
import { LibraryChange } from '../library/library-change';
import { NoteChooser } from '../note-links/note-chooser';
import { NoteLinks } from '../note-links/note-links';
import { NoteTree } from '../note-tree/note-tree';
import { NoteTreeState } from '../note-tree/note-tree-state';
import { NoteTreeToolbar } from '../note-tree/note-tree-toolbar';
import { NoteView } from '../note-view/note-view';
import { FullSave } from '../saving/full-save';
import { NoteConflicts } from '../saving/note-conflicts';
import { LibrarySearch } from '../search/library-search';
import { SearchDialog } from '../search/search-dialog';
import { RememberedState } from '../settings/remembered-state';
import { SettingsPanel } from '../settings/settings-panel';
import { SettingsState } from '../settings/settings-state';
import { getTabKey, NoteTabs } from '../tabs/note-tabs';
import { getTabElementId, TabStrip } from '../tabs/tab-strip';

const resizeStep = 20;

/** The window with an open library: the left panel and the main area. */
@Component({
  selector: 'app-workspace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NoteChooser,
    NoteTree,
    NoteTreeToolbar,
    NoteView,
    SearchDialog,
    SettingsPanel,
    TabStrip,
  ],
  templateUrl: './workspace.html',
  styleUrl: './workspace.css',
  host: { '(document:keydown)': 'handleKeyDown($event)' },
})
export class Workspace {
  private readonly applicationRef = inject(ApplicationRef);
  private readonly rememberedState = inject(RememberedState);
  private readonly settingsState = inject(SettingsState);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly noteTabs = inject(NoteTabs);
  private readonly confirmation = inject(Confirmation);
  private readonly fullSave = inject(FullSave);
  private readonly windowClosing = inject(WindowClosing);
  private readonly noteConflicts = inject(NoteConflicts);
  private readonly librarySearch = inject(LibrarySearch);
  private readonly noteLinks = inject(NoteLinks);
  private readonly libraryChange = inject(LibraryChange);
  private readonly noteTree = viewChild.required(NoteTree);
  private readonly noteView = viewChild.required(NoteView);
  private dragOffset: number | null = null;

  protected readonly widthLimits = leftPanelWidthLimits;
  private readonly rememberedPanelWidth = computed(
    () => this.rememberedState.localState().leftPanelWidth,
  );
  /** Follows the pointer while the panel is resized. Remembered at the end. */
  protected readonly panelWidth = linkedSignal(() => this.rememberedPanelWidth());
  protected readonly panelWidthStyle = computed(() => `${this.panelWidth()}px`);

  protected readonly isTabStripShown = this.noteTabs.isStripShown;
  protected readonly currentTabId = computed(() => {
    const currentTab = this.noteTabs.currentTab();

    return currentTab && this.isTabStripShown() ? getTabElementId(getTabKey(currentTab)) : null;
  });

  /** The application has something to say before the user can go on. */
  private readonly isInterrupted = computed(
    () => this.windowClosing.isClosing() || this.noteConflicts.conflicts().length > 0,
  );

  /** The settings take the place of the tree, so that the note shows every change at once. */
  protected readonly isSettingsOpen = linkedSignal({
    source: this.noteTreeState.renamedKey,
    // A new item gets its name in the tree.
    computation: (renamedKey, previous?: { value: boolean }) =>
      renamedKey === null && (previous?.value ?? false),
  });
  private isTreeLeftForSettings = false;

  constructor() {
    this.noteTabs.restore();

    // The page cannot be drawn again while it is being drawn.
    afterNextRender(() => setTimeout(() => this.focusContent()));

    let wasInterrupted = false;

    effect(() => {
      const isInterrupted = this.isInterrupted();

      if (isInterrupted) {
        this.librarySearch.close();
        this.noteLinks.stopChoosing();
      }

      if (wasInterrupted && !isInterrupted) {
        setTimeout(() => this.focusContent());
      }

      wasInterrupted = isInterrupted;
    });
  }

  /** Lets the user go on typing at once, or choose a note when none is open. */
  private focusContent(): void {
    if (this.noteTreeState.selectedNote()) {
      this.focusNote();
    } else {
      this.noteTree().focus();
    }
  }

  protected focusNote(): void {
    this.noteView().focus();
  }

  /** The search was closed without choosing a result. */
  protected returnFocus(): void {
    // The browser gives the focus back to the element that had it before.
    this.applicationRef.tick();

    if (!this.noteTree().hasFocus()) {
      this.focusContent();
    }
  }

  protected openSettings(): void {
    this.isTreeLeftForSettings = this.noteTree().hasFocus();
    this.librarySearch.close();
    this.isSettingsOpen.set(true);
  }

  /** The note was in view all the time, so its text and cursor are where the user left them. */
  protected closeSettings(): void {
    this.isSettingsOpen.set(false);
    this.applicationRef.tick();

    if (this.isTreeLeftForSettings) {
      this.noteTree().focus();
    } else {
      this.focusContent();
    }
  }

  protected handleKeyDown(event: KeyboardEvent): void {
    if (
      event.altKey ||
      event.repeat ||
      event.isComposing ||
      this.confirmation.request() ||
      this.libraryChange.isActive() ||
      this.noteLinks.isChoosing() ||
      this.isInterrupted()
    ) {
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      if (!this.librarySearch.isOpen() && this.handleTabShortcut(event)) {
        event.preventDefault();
      } else {
        this.handleLetterShortcut(event);
      }
    } else if (event.key === 'F8' && !event.shiftKey && !this.librarySearch.isOpen()) {
      event.preventDefault();
      void this.settingsState.toggleFocusMode();
    }
  }

  /** The next key must already get into the other note. */
  private handleTabShortcut(event: KeyboardEvent): boolean {
    const digit = findDigit(event);

    if (event.key === 'Tab') {
      this.finishRenaming();
      this.noteTabs.selectByOffset(event.shiftKey ? -1 : 1);
    } else if (event.shiftKey) {
      return false;
    } else if (digit) {
      this.finishRenaming();

      if (!this.noteTabs.selectByIndex(digit - 1)) {
        return true;
      }
    } else if (isLetterKey(event, 'w')) {
      const currentTab = this.noteTabs.currentTab();

      if (!currentTab || !this.isTabStripShown()) {
        return true;
      }

      this.finishRenaming();
      this.noteTabs.close(currentTab);
    } else {
      return false;
    }

    this.focusNote();

    return true;
  }

  private handleLetterShortcut(event: KeyboardEvent): void {
    if (isCommaKey(event) && !event.shiftKey) {
      event.preventDefault();
      this.finishRenaming();

      if (this.isSettingsOpen()) {
        this.closeSettings();
      } else {
        this.openSettings();
        this.showBeforeNextKey();
      }
    } else if (isLetterKey(event, 's') && !event.shiftKey) {
      event.preventDefault();
      this.finishRenaming();
      void this.fullSave.save();
    } else if (isLetterKey(event, 'f') && !event.shiftKey) {
      event.preventDefault();
      this.librarySearch.open();
      this.showBeforeNextKey();
    } else if (isLetterKey(event, 'n') && !this.librarySearch.isOpen()) {
      event.preventDefault();
      // Until the note is created, typed text must not get into the previous one. This also
      // finishes a renaming.
      this.noteTree().focus();
      void this.noteTreeState.createNote(event.shiftKey);
    }
  }

  /** Otherwise a key pressed in the same frame would get into the note. */
  private showBeforeNextKey(): void {
    this.applicationRef.tick();
  }

  /** Accepts the name that is being typed. Otherwise the field could disappear with it. */
  private finishRenaming(): void {
    if (this.noteTreeState.renamedKey() !== null) {
      // The field accepts the name when it loses the focus.
      this.noteTree().focus();
    }
  }

  protected startResize(event: PointerEvent): void {
    if (event.button === 0) {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      this.dragOffset = event.clientX - this.panelWidth();
    }
  }

  protected resize(event: PointerEvent): void {
    if (this.dragOffset !== null) {
      this.setPanelWidth(event.clientX - this.dragOffset);
    }
  }

  protected finishResize(): void {
    if (this.dragOffset !== null) {
      this.dragOffset = null;
      this.rememberPanelWidth();
    }
  }

  protected resizeWithKeyboard(event: KeyboardEvent): void {
    const widthChange = { ArrowLeft: -resizeStep, ArrowRight: resizeStep }[event.key];

    if (widthChange) {
      event.preventDefault();
      this.setPanelWidth(this.panelWidth() + widthChange);
      this.rememberPanelWidth();
    }
  }

  private setPanelWidth(width: number): void {
    const { minimum, maximum } = leftPanelWidthLimits;
    this.panelWidth.set(Math.round(Math.min(Math.max(width, minimum), maximum)));
  }

  private rememberPanelWidth(): void {
    this.rememberedState.change({ leftPanelWidth: this.panelWidth() });
  }
}
