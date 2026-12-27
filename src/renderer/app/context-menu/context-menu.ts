import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

export interface ContextMenuItem<Action extends string = string> {
  action: Action;
  label: string;
  shortcut?: string;
  isEnabled: boolean;
  /** Draws a line above the item. */
  startsGroup?: boolean;
}

const viewportMargin = 4;

/** The browser closes the menu on Escape and on a click outside, and returns the focus. */
@Component({
  selector: 'app-context-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './context-menu.html',
  styleUrl: './context-menu.css',
})
export class ContextMenu<Action extends string> {
  readonly items = input.required<readonly ContextMenuItem<Action>[]>();
  readonly actionChosen = output<Action>();

  private readonly menu = viewChild.required<ElementRef<HTMLElement>>('menu');

  /** Opens the menu at a point of the window. */
  open(x: number, y: number): void {
    const menu = this.menu().nativeElement;
    menu.hidePopover();
    menu.showPopover();

    const { width, height } = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(Math.min(x, window.innerWidth - width - viewportMargin), viewportMargin)}px`;
    menu.style.top = `${Math.max(Math.min(y, window.innerHeight - height - viewportMargin), viewportMargin)}px`;
    menu.focus();
  }

  protected choose(action: Action): void {
    // Closed first, so that the action can move the focus.
    this.menu().nativeElement.hidePopover();
    this.actionChosen.emit(action);
  }

  protected handleKeyDown(event: KeyboardEvent): void {
    const buttons = [
      ...this.menu().nativeElement.querySelectorAll<HTMLButtonElement>('button:enabled'),
    ];
    const currentIndex = buttons.findIndex((button) => button === document.activeElement);
    let nextIndex: number;

    switch (event.key) {
      case 'ArrowDown':
        nextIndex = (currentIndex + 1) % buttons.length;
        break;
      case 'ArrowUp':
        nextIndex = currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = buttons.length - 1;
        break;
      case 'Tab':
        this.menu().nativeElement.hidePopover();
        event.preventDefault();
        return;
      default:
        return;
    }

    event.preventDefault();
    buttons[nextIndex]?.focus();
  }
}
