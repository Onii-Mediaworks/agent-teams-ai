import { join } from 'node:path';

import { approvalDialog, createDevPipeline, installDevPipeline } from '@features/dev-pipeline/main';
import { getAppDataPath } from '@main/utils/pathDecoder';
import { dialog, safeStorage } from 'electron';

/** Connected systems need the desktop app: for its keychain, and to ask a person. */
export function setUpDevPipeline(): void {
  installDevPipeline(
    createDevPipeline({
      directory: join(getAppDataPath(), 'pipeline'),
      secrets: {
        // Without a real keyring, Linux "encryption" uses a fixed password.
        available: () =>
          safeStorage.isEncryptionAvailable() &&
          (process.platform !== 'linux' ||
            safeStorage.getSelectedStorageBackend() !== 'basic_text'),
        encrypt: (value) => safeStorage.encryptString(value),
        decrypt: (value) => safeStorage.decryptString(value),
      },
      approve: approvalDialog({
        showMessageBox: (options) => dialog.showMessageBox(options),
      }),
    })
  );
}
