import { ipcMain } from 'electron';

import { ipcChannels, type MainProcessMethods } from '../shared/application-bridge';
import { isRendererUrl } from './renderer-location';

type UntypedMethods = Record<string, (...methodArguments: unknown[]) => Promise<unknown>>;

/** Makes the methods available to the application's own page and to nothing else. */
export function registerIpcHandlers(
  mainProcessMethods: MainProcessMethods,
  rendererUrl: string,
): void {
  const untypedMethods = mainProcessMethods as unknown as UntypedMethods;

  for (const [methodName, channel] of Object.entries(ipcChannels)) {
    ipcMain.handle(channel, (event, ...methodArguments: unknown[]) => {
      if (!isRendererUrl(event.senderFrame?.url ?? '', rendererUrl)) {
        throw new Error(`Rejected IPC call to "${channel}" from an unknown page`);
      }

      return untypedMethods[methodName]?.(...methodArguments);
    });
  }
}
