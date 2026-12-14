/**
 * What the desktop preload imports from `electron`, implemented for a browser.
 * The web bridge build aliases `electron` to this file, so the browser runs the
 * same preload, and therefore the same UI, as the desktop app.
 */
import { browserTokens } from './browserTokens';
import { createRemoteIpcRenderer } from './remoteIpcRenderer';

function randomClientId(): string {
  // Not randomUUID: that requires a secure context.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

export const ipcRenderer = Object.assign(
  createRemoteIpcRenderer({
    clientId: randomClientId(),
    confirmActivation: (message) => window.confirm(message),
    openEvents: (url) =>
      new EventSource(url) as unknown as ReturnType<
        Parameters<typeof createRemoteIpcRenderer>[0]['openEvents']
      >,
    fetch: (url, init) => window.fetch(url, init),
    reload: () => window.location.reload(),
  }),
  { browserTokens: browserTokens(window.fetch.bind(window)) }
);

export const contextBridge = {
  exposeInMainWorld(key: string, value: unknown): void {
    Object.assign(window, { [key]: value });
  },
};

/** Browsers do not reveal local file paths. */
export const webUtils = {
  getPathForFile: (): string => '',
};
