import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';

import { RememberedState } from '../settings/remembered-state';

const writeDelayMilliseconds = 500;

/**
 * Remembers the active node of every note between restarts. It changes with almost every key
 * press in the editor, so it is written with a delay, and at once when the user leaves the
 * window or closes it.
 */
@Injectable({ providedIn: 'root' })
export class ActiveNodeMemory {
  private readonly rememberedState = inject(RememberedState);
  /** By note key. Not passed to `RememberedState` yet. */
  private readonly pendingNodeIndexes = new Map<string, number>();
  private timeoutId: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    const write = (): void => this.write();
    window?.addEventListener('blur', write);
    window?.addEventListener('pagehide', write);

    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timeoutId);
      window?.removeEventListener('blur', write);
      window?.removeEventListener('pagehide', write);
    });
  }

  /** The first node if nothing is remembered. */
  get(noteKey: string): number {
    return (
      this.pendingNodeIndexes.get(noteKey) ??
      this.rememberedState.localState().activeNodeIndexes[noteKey] ??
      0
    );
  }

  set(noteKey: string, nodeIndex: number): void {
    if (this.get(noteKey) === nodeIndex) {
      return;
    }

    this.pendingNodeIndexes.set(noteKey, nodeIndex);
    clearTimeout(this.timeoutId);
    this.timeoutId = setTimeout(() => this.write(), writeDelayMilliseconds);
  }

  private write(): void {
    clearTimeout(this.timeoutId);

    if (this.pendingNodeIndexes.size === 0) {
      return;
    }

    const { activeNodeIndexes } = this.rememberedState.localState();
    this.rememberedState.change({
      activeNodeIndexes: { ...activeNodeIndexes, ...Object.fromEntries(this.pendingNodeIndexes) },
    });
    this.pendingNodeIndexes.clear();
  }
}
