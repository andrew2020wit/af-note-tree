import { contextBridge, ipcRenderer } from 'electron';

import {
  applicationBridgeKey,
  closeRequestedChannel,
  ipcChannels,
  keyboardLanguageChannel,
} from '../shared/application-bridge';

// Every method only passes its arguments to the main process, see `MainProcessMethods`.
const mainProcessMethods = Object.fromEntries(
  Object.entries(ipcChannels).map(([methodName, channel]) => [
    methodName,
    (...methodArguments: unknown[]) => ipcRenderer.invoke(channel, ...methodArguments),
  ]),
);

contextBridge.exposeInMainWorld(applicationBridgeKey, {
  ...mainProcessMethods,
  onCloseRequested: (listener: () => void) => {
    ipcRenderer.on(closeRequestedChannel, () => listener());
  },
  onKeyboardLanguageChanged: (listener: (language: string | null) => void) => {
    ipcRenderer.on(keyboardLanguageChannel, (_event, language: string | null) =>
      listener(language),
    );
  },
});
