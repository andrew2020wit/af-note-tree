import { InjectionToken } from '@angular/core';

import { type ApplicationBridge, applicationBridgeKey } from '../../shared/application-bridge';

declare global {
  interface Window {
    /** Exposed by the preload script. */
    readonly [applicationBridgeKey]: ApplicationBridge;
  }
}

export const APPLICATION_BRIDGE = new InjectionToken<ApplicationBridge>('ApplicationBridge', {
  providedIn: 'root',
  factory: () => window[applicationBridgeKey],
});
