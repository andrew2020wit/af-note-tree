import {
  afterRenderEffect,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ContextMenu, type ContextMenuItem } from '../context-menu/context-menu';
import { Icon } from '../icon/icon';
import { NoteWriter } from '../saving/note-writer';
import { NoteTabs } from '../tabs/note-tabs';
import type { DropPlace, MoveDirection } from './note-moves';
import { NoteTreeState } from './note-tree-state';
import type { TreeRow } from './tree-rows';

type MenuAction =
  | 'openInOwnTab'
  | 'newNote'
  | 'newNestedNote'
  | 'rename'
  | 'moveUp'
  | 'moveDown'
  | 'nest'
  | 'unnest'
  | 'delete';

/** A pressed note that becomes a drag after the pointer has moved far enough. */
interface NoteDrag {
  row: TreeRow;
  startX: number;
  startY: number;
  x: number;
  y: number;
  isActive: boolean;
}

interface DropTarget {
  key: string;
  place: DropPlace;
}

const moveDirections: Partial<Record<string, MoveDirection>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowRight: 'nest',
  ArrowLeft: 'unnest',
};

const dragStartDistance = 5;
/** Part of the row height at its top and bottom that means a place between rows. */
const dropEdgeShare = 0.28;
const scrollEdgeHeight = 28;
const scrollStep = 8;
const expandDelayMilliseconds = 700;

/** Books and notes of the left panel. Handles the keyboard and moving notes with the mouse. */
@Component({
  selector: 'app-note-tree',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ContextMenu, Icon],
  templateUrl: './note-tree.html',
  styleUrl: './note-tree.css',
})
export class NoteTree {
  /** The user wants to work with the text of the selected note. */
  readonly noteOpened = output();

  private readonly applicationRef = inject(ApplicationRef);
  private readonly noteTreeState = inject(NoteTreeState);
  private readonly noteTabs = inject(NoteTabs);
  private readonly noteWriter = inject(NoteWriter);
  private readonly tree = viewChild.required<ElementRef<HTMLElement>>('tree');
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly contextMenu = viewChild.required(ContextMenu);
  private readonly noteDrag = signal<NoteDrag | null>(null);
  private readonly dropTargetSignal = signal<DropTarget | null>(null);
  private hoveredKey: string | null = null;
  private hoveredSince = 0;
  private animationFrameId = 0;

  protected readonly rows = this.noteTreeState.rows;
  protected readonly renamedKey = this.noteTreeState.renamedKey;
  protected readonly selectedKey = computed(() => this.noteTreeState.selectedRow()?.key ?? null);
  protected readonly dropTarget = this.dropTargetSignal.asReadonly();
  protected readonly activeDrag = computed(() => {
    const noteDrag = this.noteDrag();

    return noteDrag?.isActive ? noteDrag : null;
  });

  protected readonly menuItems = computed<ContextMenuItem<MenuAction>[]>(() => {
    const canChange = this.noteTreeState.canChangeSelection();
    const isNote = this.noteTreeState.selectedNote() !== null;
    const commonItems: ContextMenuItem<MenuAction>[] = [
      { action: 'newNote', label: 'New note', shortcut: 'Ctrl+N', isEnabled: canChange },
    ];
    const lastItems: ContextMenuItem<MenuAction>[] = [
      {
        action: 'rename',
        label: 'Rename',
        shortcut: 'F2',
        isEnabled: canChange,
        startsGroup: true,
      },
      { action: 'delete', label: 'Delete…', shortcut: 'Del', isEnabled: canChange },
    ];

    if (!isNote) {
      return [...commonItems, ...lastItems];
    }

    return [
      {
        action: 'openInOwnTab',
        label: 'Open in its own tab',
        shortcut: 'Ctrl+Enter',
        isEnabled: true,
      },
      ...commonItems.map((item) => ({ ...item, startsGroup: true })),
      {
        action: 'newNestedNote',
        label: 'New nested note',
        shortcut: 'Ctrl+Shift+N',
        isEnabled: canChange,
      },
      {
        action: 'moveUp',
        label: 'Move up',
        shortcut: 'Ctrl+↑',
        isEnabled: this.noteTreeState.canMoveSelection('up'),
        startsGroup: true,
      },
      {
        action: 'moveDown',
        label: 'Move down',
        shortcut: 'Ctrl+↓',
        isEnabled: this.noteTreeState.canMoveSelection('down'),
      },
      {
        action: 'nest',
        label: 'Nest into the note above',
        shortcut: 'Ctrl+→',
        isEnabled: this.noteTreeState.canMoveSelection('nest'),
      },
      {
        action: 'unnest',
        label: 'Move one level up',
        shortcut: 'Ctrl+←',
        isEnabled: this.noteTreeState.canMoveSelection('unnest'),
      },
      ...lastItems,
    ];
  });

  private readonly failedKeys = computed(
    () => new Set(this.noteWriter.failedNotes().map((note) => note.key)),
  );

  constructor() {
    afterRenderEffect(() => {
      const selectedKey = this.selectedKey();
      // A moved row keeps its key but gets a new place.
      this.rows();

      if (selectedKey !== null) {
        this.findRowElement(selectedKey)?.scrollIntoView({ block: 'nearest' });
      }
    });

    afterRenderEffect(() => {
      const nameInput = this.nameInput()?.nativeElement;
      nameInput?.focus();
      nameInput?.select();
    });

    inject(DestroyRef).onDestroy(() => this.cancelDrag());
  }

  hasFocus(): boolean {
    return document.activeElement === this.tree().nativeElement;
  }

  protected getRowId(key: string): string {
    return `tree-item-${key}`;
  }

  protected isWriteFailed(row: TreeRow): boolean {
    return this.failedKeys().has(row.key);
  }

  protected getUnsavedLabel(row: TreeRow): string {
    if (this.isWriteFailed(row)) {
      return 'Not written to disk';
    }

    return row.unsavedMark === 'own' ? 'Unsaved' : 'Has unsaved notes';
  }

  protected getProblemLabel(row: TreeRow): string {
    return row.problem === 'missingNote' ? 'missing' : 'unreadable';
  }

  protected handleTreeKeyDown(event: KeyboardEvent): void {
    if (event.target !== this.tree().nativeElement) {
      return;
    }

    if (this.activeDrag()) {
      if (event.key === 'Escape') {
        this.cancelDrag();
      }

      event.preventDefault();
      return;
    }

    const isHandled =
      event.ctrlKey || event.metaKey
        ? this.handleControlKey(event)
        : !event.altKey && !event.shiftKey && this.handleKey(event.key);

    if (isHandled) {
      event.preventDefault();
    }
  }

  protected handleNameKeyDown(event: KeyboardEvent): void {
    // Input methods use Enter and Escape for their own choices.
    if (event.isComposing) {
      return;
    }

    if (event.key === 'Enter') {
      // Otherwise the browser would put a line break into the note that gets the focus.
      event.preventDefault();

      // Losing the focus finishes the renaming.
      if (this.noteTreeState.isNamingNewNote()) {
        this.noteOpened.emit();
      } else {
        this.focus();
      }
    } else if (event.key === 'Escape') {
      this.noteTreeState.cancelRename();
      this.focus();
    } else if (event.key === 'Tab' && !event.shiftKey && this.openNoteText()) {
      event.preventDefault();
    }
  }

  protected finishRename(name: string): void {
    void this.noteTreeState.finishRename(name);
  }

  protected openContextMenu(event: MouseEvent): void {
    if (this.isInsideNameInput(event)) {
      return;
    }

    event.preventDefault();

    const pressedRow = this.findRowAt(event.target);

    if (pressedRow) {
      this.noteTreeState.selectRow(pressedRow);
    }

    const selectedKey = this.selectedKey();

    if (selectedKey === null) {
      return;
    }

    if (pressedRow) {
      this.contextMenu().open(event.clientX, event.clientY);
    } else if (event.button !== 2) {
      // The menu key: there is no pointer position, so the menu goes to the selected row.
      const rowRectangle = this.findRowElement(selectedKey)?.getBoundingClientRect();
      this.contextMenu().open((rowRectangle?.left ?? 0) + 40, rowRectangle?.bottom ?? 0);
    }
  }

  protected runMenuAction(action: MenuAction): void {
    switch (action) {
      case 'openInOwnTab':
        this.openInOwnTab();
        break;
      case 'newNote':
        void this.noteTreeState.createNote(false);
        break;
      case 'newNestedNote':
        void this.noteTreeState.createNote(true);
        break;
      case 'rename':
        this.noteTreeState.startRename();
        break;
      case 'moveUp':
        void this.noteTreeState.moveSelection('up');
        break;
      case 'moveDown':
        void this.noteTreeState.moveSelection('down');
        break;
      case 'nest':
        void this.noteTreeState.moveSelection('nest');
        break;
      case 'unnest':
        void this.noteTreeState.moveSelection('unnest');
        break;
      case 'delete':
        void this.noteTreeState.deleteSelection();
        break;
    }
  }

  protected handlePointerDown(event: PointerEvent): void {
    const row = this.findRowAt(event.target);

    if (event.button > 1 || !row || this.isInsideNameInput(event)) {
      return;
    }

    if (event.button === 1 || event.ctrlKey || event.metaKey) {
      this.openRowInOwnTab(row);
      return;
    }

    if ((event.target as Element).closest('[data-toggle]')) {
      this.noteTreeState.setExpanded(row, !row.isExpanded);
      return;
    }

    this.noteTreeState.selectRow(row);

    if (row.noteId !== null) {
      const { clientX: x, clientY: y } = event;
      this.noteDrag.set({ row, startX: x, startY: y, x, y, isActive: false });
    }
  }

  /** Otherwise the middle button starts scrolling. */
  protected handleMouseDown(event: MouseEvent): void {
    if (event.button === 1) {
      event.preventDefault();
      this.focus();
    }
  }

  protected handlePointerMove(event: PointerEvent): void {
    const noteDrag = this.noteDrag();

    if (!noteDrag) {
      return;
    }

    const { clientX: x, clientY: y } = event;
    const distance = Math.hypot(x - noteDrag.startX, y - noteDrag.startY);
    const isActive = noteDrag.isActive || distance >= dragStartDistance;

    if (isActive && !noteDrag.isActive) {
      this.tree().nativeElement.setPointerCapture(event.pointerId);
      this.animationFrameId = requestAnimationFrame(() => this.continueDrag());
    }

    this.noteDrag.set({ ...noteDrag, x, y, isActive });
  }

  protected handlePointerUp(): void {
    if (this.activeDrag()) {
      this.updateDropTarget();
    }

    const activeDrag = this.activeDrag();
    const dropTarget = this.dropTargetSignal();
    const targetRow = this.rows().find((row) => row.key === dropTarget?.key);
    this.cancelDrag();

    if (activeDrag && dropTarget && targetRow) {
      void this.noteTreeState.dropNote(activeDrag.row, targetRow, dropTarget.place);
    }
  }

  protected cancelDrag(): void {
    cancelAnimationFrame(this.animationFrameId);
    this.noteDrag.set(null);
    this.dropTargetSignal.set(null);
    this.hoveredKey = null;
  }

  private handleKey(key: string): boolean {
    switch (key) {
      case 'ArrowUp':
        this.noteTreeState.selectByOffset(-1);
        return true;
      case 'ArrowDown':
        this.noteTreeState.selectByOffset(1);
        return true;
      case 'Home':
        this.noteTreeState.selectByOffset(-Infinity);
        return true;
      case 'End':
        this.noteTreeState.selectByOffset(Infinity);
        return true;
      case 'ArrowRight':
        this.noteTreeState.expandOrSelectChild();
        return true;
      case 'ArrowLeft':
        this.noteTreeState.collapseOrSelectParent();
        return true;
      case 'Enter':
        this.openSelection();
        return true;
      case 'Tab':
        // From a book it goes on to the next control, so all of them stay within reach.
        return this.openNoteText();
      case 'F2':
        this.noteTreeState.startRename();
        // The next key must already get into the field.
        this.applicationRef.tick();
        return true;
      case 'Delete':
        void this.noteTreeState.deleteSelection();
        return true;
      default:
        return false;
    }
  }

  private handleControlKey(event: KeyboardEvent): boolean {
    if (event.key === 'Enter' && !event.altKey && !event.shiftKey) {
      this.openInOwnTab();
      return true;
    }

    const direction = moveDirections[event.key];

    if (!direction || event.altKey || event.shiftKey) {
      return false;
    }

    void this.noteTreeState.moveSelection(direction);

    return true;
  }

  /** Enter goes to the text of a note, and expands or collapses a book. */
  private openSelection(): void {
    const row = this.noteTreeState.selectedRow();

    if (!this.openNoteText() && row && row.childCount > 0) {
      this.noteTreeState.setExpanded(row, !row.isExpanded);
    }
  }

  /** Returns `false` when no note is selected. */
  private openNoteText(): boolean {
    if (!this.noteTreeState.selectedNote()) {
      return false;
    }

    this.noteOpened.emit();

    return true;
  }

  /** Goes to the text of the selected note too, like Enter. */
  private openInOwnTab(): void {
    const selectedNote = this.noteTreeState.selectedNote();

    if (selectedNote) {
      this.noteTabs.openInOwnTab(selectedNote);
      this.noteOpened.emit();
    }
  }

  private openRowInOwnTab(row: TreeRow): void {
    const { bookId, noteId } = row;

    if (noteId === null) {
      this.noteTreeState.selectRow(row);
    } else {
      this.noteTabs.openInOwnTab({ bookId, noteId });
    }
  }

  /** Runs on every frame of a drag: rows move under a pointer that stays in place. */
  private continueDrag(): void {
    const activeDrag = this.activeDrag();

    if (!activeDrag) {
      return;
    }

    const tree = this.tree().nativeElement;
    const { top, bottom } = tree.getBoundingClientRect();

    if (activeDrag.y < top + scrollEdgeHeight) {
      tree.scrollTop -= scrollStep;
    } else if (activeDrag.y > bottom - scrollEdgeHeight) {
      tree.scrollTop += scrollStep;
    }

    this.updateDropTarget();
    this.expandHoveredRow();
    this.animationFrameId = requestAnimationFrame(() => this.continueDrag());
  }

  private updateDropTarget(): void {
    const activeDrag = this.activeDrag();

    if (!activeDrag) {
      return;
    }

    const element = document.elementFromPoint(activeDrag.x, activeDrag.y);
    const targetRow = this.findRowAt(element);
    const place = targetRow && this.findDropPlace(targetRow, activeDrag.y);
    const dropTarget =
      targetRow && place && this.noteTreeState.canDropNote(activeDrag.row, targetRow, place)
        ? { key: targetRow.key, place }
        : null;
    const currentTarget = this.dropTargetSignal();

    if (dropTarget?.key !== currentTarget?.key || dropTarget?.place !== currentTarget?.place) {
      this.dropTargetSignal.set(dropTarget);
    }

    const hoveredKey = place === 'inside' ? targetRow!.key : null;

    if (hoveredKey !== this.hoveredKey) {
      this.hoveredKey = hoveredKey;
      this.hoveredSince = performance.now();
    }
  }

  /** Holding a note over a collapsed one opens it, to drop the note deeper. */
  private expandHoveredRow(): void {
    if (
      this.hoveredKey === null ||
      performance.now() - this.hoveredSince < expandDelayMilliseconds
    ) {
      return;
    }

    const hoveredRow = this.rows().find((row) => row.key === this.hoveredKey);

    if (
      hoveredRow &&
      hoveredRow.childCount > 0 &&
      !hoveredRow.isExpanded &&
      hoveredRow.key !== this.activeDrag()?.row.key
    ) {
      this.noteTreeState.setExpanded(hoveredRow, true);
    }
  }

  private findDropPlace(targetRow: TreeRow, y: number): DropPlace {
    const rectangle = this.findRowElement(targetRow.key)?.getBoundingClientRect();
    const heightShare = rectangle ? (y - rectangle.top) / rectangle.height : 0.5;

    // The line under an expanded row is above its first child.
    if (heightShare > 1 - dropEdgeShare && targetRow.isExpanded) {
      return 'insideStart';
    }

    if (
      targetRow.noteId === null ||
      (heightShare >= dropEdgeShare && heightShare <= 1 - dropEdgeShare)
    ) {
      return 'inside';
    }

    return heightShare < dropEdgeShare ? 'before' : 'after';
  }

  private findRowAt(target: EventTarget | null): TreeRow | null {
    const rowElement =
      target instanceof Element ? target.closest<HTMLElement>('[data-row-key]') : null;

    if (!rowElement || !this.tree().nativeElement.contains(rowElement)) {
      return null;
    }

    return this.rows().find((row) => row.key === rowElement.dataset['rowKey']) ?? null;
  }

  private findRowElement(key: string): HTMLElement | null {
    return document.getElementById(this.getRowId(key));
  }

  private isInsideNameInput(event: Event): boolean {
    return event.target === this.nameInput()?.nativeElement;
  }

  focus(): void {
    this.tree().nativeElement.focus();
  }
}
