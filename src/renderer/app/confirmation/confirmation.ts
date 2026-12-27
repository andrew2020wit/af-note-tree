import { Injectable, signal } from '@angular/core';

export interface ConfirmationRequest {
  title: string;
  text: string;
  confirmLabel: string;
  /** Whether something is lost after the confirmation. */
  isDestructive: boolean;
}

/** Asks the user before an action that cannot be undone. */
@Injectable({ providedIn: 'root' })
export class Confirmation {
  private readonly requestSignal = signal<ConfirmationRequest | null>(null);
  private resolveAnswer: ((isConfirmed: boolean) => void) | null = null;

  /** The question on the screen. */
  readonly request = this.requestSignal.asReadonly();

  ask(request: ConfirmationRequest): Promise<boolean> {
    this.answer(false);
    this.requestSignal.set(request);

    return new Promise((resolve) => {
      this.resolveAnswer = resolve;
    });
  }

  answer(isConfirmed: boolean): void {
    this.requestSignal.set(null);
    this.resolveAnswer?.(isConfirmed);
    this.resolveAnswer = null;
  }
}
