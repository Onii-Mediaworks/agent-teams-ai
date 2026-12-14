import { dirname, join } from 'node:path';

import { getControlEndpointPort } from '@main/http/controlEndpoint';
import { getAppDataPath } from '@main/utils/pathDecoder';
import { resolveRendererEntry } from '@main/utils/rendererEntry';
import { createLogger } from '@shared/utils/logger';
import { app, ipcMain } from 'electron';

import { API_TOKEN_CHANNELS, type CreateApiTokenRequest } from '../../contracts/apiTokens';
import { WEB_UI_SETTINGS_CHANNELS, type WebUiSettingsUpdate } from '../../contracts/settings';
import { OWNER } from '../../core/domain/roles';
import { ApiOriginsStore } from '../infrastructure/apiOriginsStore';
import { ApiTokenStore } from '../infrastructure/apiTokenStore';
import {
  createWebRemoteServer,
  type WebRemoteServer,
} from '../infrastructure/createWebRemoteServer';
import { type CapturableIpcMain, IpcRegistry } from '../infrastructure/ipcRegistry';
import { readWebRemoteConfig, type WebRemoteConfig } from '../infrastructure/webRemoteConfig';

import { createWebUiController, type RunningServer } from './webUiController';

import type { ControlWriter } from '../infrastructure/controlHttp';

const logger = createLogger('WebRemote');

let controlWriter: ControlWriter | undefined;
export function setControlWriter(writer: ControlWriter): void {
  controlWriter = writer;
}

/** Whoever is at the desktop owns the app, so they may make any token. */
const DESKTOP_OWNER = { ...OWNER('desktop'), source: 'desktop' as const };

/**
 * The browser UI, off until the owner turns it on in settings or by environment.
 * Must be called before the app registers any IPC handler.
 */
export function installWebRemote(env: NodeJS.ProcessEnv = process.env): void {
  let environment: WebRemoteConfig | null = null;
  try {
    environment = readWebRemoteConfig(env);
  } catch (error) {
    logger.error('Web UI not started:', error instanceof Error ? error.message : String(error));
    return;
  }

  const apiTokens = new ApiTokenStore(join(getAppDataPath(), 'web-ui', 'api-tokens.json'));
  const apiOrigins = new ApiOriginsStore(join(getAppDataPath(), 'web-ui', 'api-origins.json'));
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

  const start = async (config: WebRemoteConfig): Promise<RunningServer> => {
    const created = await createWebRemoteServer({
      config,
      paidActivation: () => controller.paidActivation(),
      setPaidActivation: (enabled) => controller.setPaidActivation(enabled),
      registry,
      rendererDir: dirname(resolveRendererEntry(__dirname).filePath),
      log: (message) => logger.warn(message),
      controlPort: getControlEndpointPort,
      writer: () => controlWriter,
      apiTokens,
      apiOrigins,
    });
    const address = await created.app.listen({ host: config.host, port: config.port });
    server = created;
    logger.warn(`Web UI listening on ${address}`);
    return {
      address,
      close: async () => {
        if (server === created) server = null;
        await created.app.close();
      },
    };
  };

  const controller = createWebUiController({
    settingsFile: () => join(getAppDataPath(), 'web-ui', 'settings.json'),
    environment,
    start,
    log: (message) => logger.error(message),
  });
  ipcMain.handle(WEB_UI_SETTINGS_CHANNELS.get, () => controller.view());
  ipcMain.handle(WEB_UI_SETTINGS_CHANNELS.save, (_event, update: WebUiSettingsUpdate) =>
    controller.save(update)
  );

  ipcMain.handle(
    API_TOKEN_CHANNELS.getPaidActivation,
    async () => (await controller.view()).settings.allowAutomatedPaidActivation
  );
  ipcMain.handle(API_TOKEN_CHANNELS.setPaidActivation, (_event, enabled: boolean) =>
    controller.setPaidActivation(enabled)
  );
  ipcMain.handle(API_TOKEN_CHANNELS.list, () => apiTokens.list(DESKTOP_OWNER));
  ipcMain.handle(API_TOKEN_CHANNELS.create, (_event, request: CreateApiTokenRequest) =>
    apiTokens.create(request ?? { name: '', expiresInDays: null }, DESKTOP_OWNER)
  );
  ipcMain.handle(API_TOKEN_CHANNELS.getOrigins, () => apiOrigins.list());
  ipcMain.handle(API_TOKEN_CHANNELS.setOrigins, (_event, origins: unknown) =>
    apiOrigins.set(origins)
  );
  ipcMain.handle(API_TOKEN_CHANNELS.revoke, (_event, id: unknown) =>
    typeof id === 'string' ? apiTokens.revoke(id, DESKTOP_OWNER) : undefined
  );

  void app.whenReady().then(() => controller.apply());
  app.once('will-quit', () => void controller.stop());
}
