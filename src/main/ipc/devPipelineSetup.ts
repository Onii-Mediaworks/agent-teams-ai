import { join } from 'node:path';

import { DEV_PIPELINE_CHANNELS } from '@features/dev-pipeline/contracts';
import {
  approvalDialog,
  createDevPipeline,
  installDevPipeline,
  pipelineManagement,
} from '@features/dev-pipeline/main';
import { getAppDataPath } from '@main/utils/pathDecoder';
import { dialog, ipcMain, safeStorage } from 'electron';

/** Connected systems need the desktop app: for its keychain, and to ask a person. */
export function setUpDevPipeline(): void {
  const pipeline = createDevPipeline({
    directory: join(getAppDataPath(), 'pipeline'),
    secrets: {
      // Without a real keyring, Linux "encryption" uses a fixed password.
      available: () =>
        safeStorage.isEncryptionAvailable() &&
        (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
      encrypt: (value) => safeStorage.encryptString(value),
      decrypt: (value) => safeStorage.decryptString(value),
    },
    approve: approvalDialog({
      showMessageBox: (options) => dialog.showMessageBox(options),
    }),
  });
  installDevPipeline(pipeline);

  const manage = pipelineManagement(pipeline, () => process.env.AGENT_TEAMS_SANDBOX === '1');
  ipcMain.handle(DEV_PIPELINE_CHANNELS.get, () => manage.get());
  ipcMain.handle(DEV_PIPELINE_CHANNELS.saveConnection, (_event, update) =>
    manage.saveConnection(update)
  );
  ipcMain.handle(DEV_PIPELINE_CHANNELS.removeConnection, (_event, id) =>
    manage.removeConnection(String(id))
  );
  ipcMain.handle(DEV_PIPELINE_CHANNELS.saveGrant, (_event, grant) => manage.saveGrant(grant));
  ipcMain.handle(DEV_PIPELINE_CHANNELS.removeGrant, (_event, teamName, connectionId) =>
    manage.removeGrant(String(teamName), String(connectionId))
  );
}
