import { afterRenderEffect, Directive, ElementRef, inject, input } from '@angular/core';

/** Opens a `dialog` element over the whole window. The common styles are in `styles.css`. */
@Directive({ selector: 'dialog[appModalDialog]', host: { '(close)': 'reopenIfNeeded()' } })
export class ModalDialog {
  readonly isOpen = input.required<boolean>({ alias: 'appModalDialog' });

  private readonly dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect(() => {
      // The browser keeps the focus inside an open dialog and returns it on closing.
      if (this.isOpen() && !this.dialog.open) {
        this.open();
      } else if (!this.isOpen() && this.dialog.open) {
        this.dialog.close();
      }
    });
  }

  /**
   * The browser may close the dialog by itself, and the application may open it again in the
   * same frame. Then `isOpen` has not changed, but the dialog is not on the screen.
   */
  protected reopenIfNeeded(): void {
    if (this.isOpen() && !this.dialog.open) {
      this.open();
    }
  }

  private open(): void {
    this.dialog.showModal();

    // Such a dialog does not want any of its buttons to have the focus.
    if (this.dialog.hasAttribute('autofocus')) {
      this.dialog.focus();
    }
  }
}
