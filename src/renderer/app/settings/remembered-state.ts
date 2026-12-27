import { inject, Injectable, signal } from '@angular/core';

import {
  defaultLocalState,
  type LocalState,
  type LocalStateChanges,
} from '../../../shared/settings';
import { APPLICATION_BRIDGE } from '../application-bridge.token';

/** What the application remembers between restarts, besides the settings. */
@Injectable({ providedIn: 'root' })
export class RememberedState {
  private readonly applicationBridge = inject(APPLICATION_BRIDGE);
  private readonly localStateSignal = signal<LocalState>(defaultLocalState);

  readonly localState = this.localStateSignal.asReadonly();

  async load(): Promise<void> {
    this.localStateSignal.set(await this.applicationBridge.getLocalState());
  }

  change(changes: LocalStateChanges): void {
    this.localStateSignal.update((localState) => ({ ...localState, ...changes }));
    // Losing this state is harmless, so a failure must not distract the user.
    this.applicationBridge.changeLocalState(changes).catch(console.error);
  }
}
