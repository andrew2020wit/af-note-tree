import {
  afterRenderEffect,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  type ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';

import type { NoteTab } from '../../../shared/settings';
import { ContextMenu, type ContextMenuItem } from '../context-menu/context-menu';
import { captureDragKeys } from '../dragging/drag-keys';
import { Icon } from '../icon/icon';
import { getShortcut } from '../keyboard';
import { finishTextInput } from '../text-input';
import { NoteTabs } from './note-tabs';
import { TabItems } from './tab-items';

type MenuAction = 'keep' | 'close' | 'closeOthers';

/** A pressed tab. It moves after the pointer has gone far enough. */
interface TabDrag {
  tab: NoteTab;
  startX: number;
  x: number;
  isActive: boolean;
}

interface DropPlace {
  /** `null` is the end of the strip. */
  nextTab: NoteTab | null;
}

const dragStartDistance = 5;
const scrollEdgeWidth = 28;
const scrollStep = 8;

/** The strip with open notes above the main area. */
@Component({
  selector: 'app-tab-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ContextMenu, Icon],
  templateUrl: './tab-strip.html',
  styleUrl: './tab-strip.css',
})
export class TabStrip {
  /** The user wants to work with the text of the current note. */
  readonly noteOpened = output();

  private readonly applicationRef = inject(ApplicationRef);
  private readonly document = inject(DOCUMENT);
  private readonly noteTabs = inject(NoteTabs);
  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');
  private readonly contextMenu = viewChild.required(ContextMenu);
  private readonly dragSignal = signal<TabDrag | null>(null);
  private readonly dropPlaceSignal = signal<DropPlace | null>(null);
  private readonly menuTab = signal<NoteTab | null>(null);
  private animationFrameId = 0;
  private releaseDragKeys: (() => void) | null = null;

  protected readonly items = inject(TabItems).items;
  protected readonly lastCurrentTab = this.noteTabs.lastCurrentTab;
  protected readonly drag = this.dragSignal.asReadonly();
  protected readonly dropPlace = this.dropPlaceSignal.asReadonly();

  protected readonly menuItems = computed<ContextMenuItem<MenuAction>[]>(() => [
    { action: 'keep', label: 'Keep this tab', isEnabled: this.menuTab()?.isTemporary ?? false },
    { action: 'close', label: 'Close', shortcut: 'Ctrl+W', isEnabled: true, startsGroup: true },
    { action: 'closeOthers', label: 'Close other tabs', isEnabled: this.items().length > 1 },
  ]);

  constructor() {
    afterRenderEffect(() => {
      this.items();

      if (!this.drag()?.isActive) {
        this.showCurrentTab();
      }
    });

    afterRenderEffect((onCleanup) => {
      const resizeObserver = new ResizeObserver(() => this.showCurrentTab());
      resizeObserver.observe(this.strip().nativeElement);
      onCleanup(() => resizeObserver.disconnect());
    });

    inject(DestroyRef).onDestroy(() => this.cancelDrag());
  }

  protected getTabId(key: string): string {
    return getTabElementId(key);
  }

  protected keep({ note }: NoteTab): void {
    this.noteTabs.keep(note);
  }

  /** The focus stays where it is, unless another note takes the place of the closed one. */
  protected close(tab: NoteTab): void {
    if (tab === this.noteTabs.currentTab()) {
      // The text of an unfinished input method belongs to the note that is still open.
      finishTextInput(this.document);
      this.noteTabs.close(tab);
      this.noteOpened.emit();
    } else {
      this.noteTabs.close(tab);
    }
  }

  /** A wheel without a horizontal axis moves the strip too. */
  protected scroll({ deltaX, deltaY }: WheelEvent): void {
    if (deltaX === 0) {
      this.strip().nativeElement.scrollLeft += deltaY;
    }
  }

  protected handleKeyDown(event: KeyboardEvent): void {
    const currentTab = this.lastCurrentTab();

    if (currentTab && this.handleKey(getShortcut(event), currentTab)) {
      event.preventDefault();
    }
  }

  protected handlePointerDown(event: PointerEvent): void {
    const tab = this.findTabAt(event.target);

    if (!tab || (event.button === 0 && (event.target as Element).closest('button'))) {
      return;
    }

    if (event.button === 1) {
      this.close(tab);
    } else if (event.button === 0) {
      finishTextInput(this.document);
      this.noteTabs.select(tab);
      this.noteOpened.emit();
      this.dragSignal.set({ tab, startX: event.clientX, x: event.clientX, isActive: false });
    }
  }

  protected handlePointerMove(event: PointerEvent): void {
    const drag = this.dragSignal();

    if (!drag) {
      return;
    }

    const x = event.clientX;
    const isActive = drag.isActive || Math.abs(x - drag.startX) >= dragStartDistance;

    if (isActive && !drag.isActive) {
      this.strip().nativeElement.setPointerCapture(event.pointerId);
      this.releaseDragKeys = captureDragKeys(() => this.cancelDrag());
      this.animationFrameId = requestAnimationFrame(() => this.continueDrag());
    }

    this.dragSignal.set({ ...drag, x, isActive });
  }

  protected handlePointerUp(): void {
    this.updateDropPlace();
    const drag = this.dragSignal();
    const dropPlace = this.dropPlaceSignal();
    this.cancelDrag();

    if (drag && dropPlace) {
      this.noteTabs.move(drag.tab, dropPlace.nextTab);
    }
  }

  protected cancelDrag(): void {
    cancelAnimationFrame(this.animationFrameId);
    this.releaseDragKeys?.();
    this.releaseDragKeys = null;
    this.dragSignal.set(null);
    this.dropPlaceSignal.set(null);
  }

  protected openContextMenu(event: MouseEvent): void {
    event.preventDefault();
    // The menu key has no place of the pointer, but its target is the tab with the focus.
    const tab = this.findTabAt(event.target);

    if (tab) {
      this.menuTab.set(tab);
      this.applicationRef.tick();
      this.contextMenu().open(event.clientX, event.clientY);
    }
  }

  protected runMenuAction(action: MenuAction): void {
    const tab = this.menuTab();

    if (!tab) {
      return;
    }

    switch (action) {
      case 'keep':
        this.keep(tab);
        break;
      case 'close':
        this.close(tab);
        break;
      case 'closeOthers':
        this.noteTabs.closeOthers(tab);
        this.noteOpened.emit();
        break;
    }
  }

  /** The focus stays in the strip, so that several keys can follow each other. */
  private handleKey(shortcut: string, currentTab: NoteTab): boolean {
    switch (shortcut) {
      case 'ArrowLeft':
        this.noteTabs.selectByOffset(-1);
        break;
      case 'ArrowRight':
        this.noteTabs.selectByOffset(1);
        break;
      case 'Home':
        this.noteTabs.selectByIndex(0);
        break;
      case 'End':
        this.noteTabs.selectByIndex(this.items().length - 1);
        break;
      case 'Ctrl+ArrowLeft':
        this.noteTabs.moveByOffset(currentTab, -1);
        break;
      case 'Ctrl+ArrowRight':
        this.noteTabs.moveByOffset(currentTab, 1);
        break;
      case 'Delete':
        this.noteTabs.close(currentTab);
        break;
      case 'Enter':
      case ' ':
        this.noteTabs.select(currentTab);
        this.noteOpened.emit();
        return true;
      default:
        return false;
    }

    this.focusCurrentTab();

    return true;
  }

  private showCurrentTab(): void {
    this.strip()
      .nativeElement.querySelector('.current')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private focusCurrentTab(): void {
    this.applicationRef.tick();

    if (this.noteTabs.isStripShown()) {
      this.strip().nativeElement.querySelector<HTMLElement>('.label[tabindex="0"]')?.focus();
    } else {
      this.noteOpened.emit();
    }
  }

  /** Runs on every frame of a drag: tabs move under a pointer that stays in place. */
  private continueDrag(): void {
    const drag = this.dragSignal();

    if (!drag?.isActive) {
      return;
    }

    const strip = this.strip().nativeElement;
    const { left, right } = strip.getBoundingClientRect();

    if (drag.x < left + scrollEdgeWidth) {
      strip.scrollLeft -= scrollStep;
    } else if (drag.x > right - scrollEdgeWidth) {
      strip.scrollLeft += scrollStep;
    }

    this.updateDropPlace();
    this.animationFrameId = requestAnimationFrame(() => this.continueDrag());
  }

  private updateDropPlace(): void {
    const drag = this.dragSignal();

    if (!drag?.isActive) {
      return;
    }

    const items = this.items();
    const draggedIndex = items.findIndex((item) => item.tab === drag.tab);
    const tabElements = [
      ...this.strip().nativeElement.querySelectorAll<HTMLElement>('[data-tab-key]'),
    ];
    const foundIndex = tabElements.findIndex((element) => {
      const { left, width } = element.getBoundingClientRect();

      return drag.x < left + width / 2;
    });
    const nextIndex = foundIndex === -1 ? items.length : foundIndex;
    // Both sides of the tab itself mean that it stays.
    const isMove =
      draggedIndex !== -1 && nextIndex !== draggedIndex && nextIndex !== draggedIndex + 1;
    const nextTab = items[nextIndex]?.tab ?? null;
    const dropPlace = this.dropPlaceSignal();

    if (!isMove) {
      this.dropPlaceSignal.set(null);
    } else if (!dropPlace || dropPlace.nextTab !== nextTab) {
      this.dropPlaceSignal.set({ nextTab });
    }
  }

  private findTabAt(target: EventTarget | null): NoteTab | null {
    const element =
      target instanceof Element ? target.closest<HTMLElement>('[data-tab-key]') : null;

    return this.items().find((item) => item.key === element?.dataset['tabKey'])?.tab ?? null;
  }
}

export function getTabElementId(key: string): string {
  return `tab-${key}`;
}
