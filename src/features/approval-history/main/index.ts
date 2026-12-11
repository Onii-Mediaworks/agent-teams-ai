import {
  APPROVAL_HISTORY_CHANNEL,
  type ApprovalHistoryEntry,
} from '@features/approval-history/contracts';

import type { IpcMain } from 'electron';

export const APPROVAL_HISTORY_LIMIT = 200;

export function registerApprovalHistoryIpc(
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>,
  ledger: { list(): ApprovalHistoryEntry[] }
): void {
  ipcMain.removeHandler(APPROVAL_HISTORY_CHANNEL);
  ipcMain.handle(APPROVAL_HISTORY_CHANNEL, () =>
    ledger
      .list()
      .sort((a, b) => (b.requestedAt ?? '').localeCompare(a.requestedAt ?? ''))
      .slice(0, APPROVAL_HISTORY_LIMIT)
  );
}
