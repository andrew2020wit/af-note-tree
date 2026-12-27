import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** How many pixels of the screen are in one pixel of the page. */
@Injectable({ providedIn: 'root' })
export class ScreenScale {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly scaleSignal = signal(this.window?.devicePixelRatio ?? 1);
  private readonly abortController = new AbortController();

  readonly scale = this.scaleSignal.asReadonly();

  constructor() {
    this.watch();
    inject(DestroyRef).onDestroy(() => this.abortController.abort());
  }

  /** The scale changes in the settings of Windows and when the window goes to another screen. */
  private watch(): void {
    // jsdom has no media queries.
    const mediaQueryList = this.window?.matchMedia?.(`(resolution: ${this.scaleSignal()}dppx)`);

    mediaQueryList?.addEventListener(
      'change',
      () => {
        this.scaleSignal.set(this.window?.devicePixelRatio ?? 1);
        this.watch();
      },
      { once: true, signal: this.abortController.signal },
    );
  }
}
