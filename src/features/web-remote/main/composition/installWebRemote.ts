import { dirname } from 'node:path';

import { resolveRendererEntry } from '@main/utils/rendererEntry';
import { createLogger } from '@shared/utils/logger';
import { app, ipcMain } from 'electron';

import {
  createWebRemoteServer,
  type WebRemoteServer,
} from '../infrastructure/createWebRemoteServer';
import { type CapturableIpcMain, IpcRegistry } from '../infrastructure/ipcRegistry';
import { readWebRemoteConfig, type WebRemoteConfig } from '../infrastructure/webRemoteConfig';

const logger = createLogger('WebRemote');

/**
 * Turns on the browser UI when it is configured, and does nothing otherwise.
 * Must be called before the app registers any IPC handler.
 */
export function installWebRemote(env: NodeJS.ProcessEnv = process.env): void {
  let config: WebRemoteConfig | null;
  try {
    config = readWebRemoteConfig(env);
  } catch (error) {
    logger.error('Web UI not started:', error instanceof Error ? error.message : String(error));
    return;
  }
  if (!config) return;

  const registry = new IpcRegistry();
  registry.capture(ipcMain as unknown as CapturableIpcMain);

  let server: WebRemoteServer | null = null;
  // Whatever the app tells its window, it also tells connected browsers.
  app.on('browser-window-created', (_event, window) => {
    const contents = window.webContents;
    const send = contents.send.bind(contents);
    contents.send = (channel: string, ...args: unknown[]) => {
      send(channel, ...args);
      server?.broadcast(channel, args);
    };
  });

  const start = async (settings: WebRemoteConfig): Promise<void> => {
    await app.whenReady();
    server = await createWebRemoteServer({
      config: settings,
      registry,
      rendererDir: dirname(resolveRendererEntry(__dirname).filePath),
      log: (message) => logger.warn(message),
    });
    const address = await server.app.listen({ host: settings.host, port: settings.port });
    logger.warn(`Web UI listening on ${address}`);
    app.once('will-quit', () => void server?.app.close());
  };
  void start(config).catch((error: unknown) => {
    logger.error('Web UI failed to start:', error instanceof Error ? error.message : String(error));
  });
}
