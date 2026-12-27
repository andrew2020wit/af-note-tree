class ResizeObserverStub implements ResizeObserver {
  observe(): void {
    // Nothing changes its size in jsdom.
  }

  unobserve(): void {
    // See above.
  }

  disconnect(): void {
    // See above.
  }
}

/**
 * jsdom has no layout. Every text looks like one line at the same place, so tests can check
 * what the editor does, but not where. The rest is checked in the real window.
 */
export function addLayoutStubs(): void {
  Element.prototype.scrollIntoView = () => undefined;
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  globalThis.ResizeObserver = ResizeObserverStub;
}

/** jsdom does not implement dialogs. */
export function addDialogStubs(): void {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
}
