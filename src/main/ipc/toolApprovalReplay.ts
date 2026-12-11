/**
 * Approval requests are pushed to the UI once. A UI that loads afterwards (a
 * reload, a crash recovery, a second client) asks for the ones still waiting and
 * receives them again on the ordinary approval event channel.
 */
import {
  TEAM_TOOL_APPROVAL_EVENT,
  TEAM_TOOL_APPROVAL_REPLAY,
} from '@preload/constants/ipcChannels';

import type { ToolApprovalRequest } from '@shared/types/team';
import type { IpcMain } from 'electron';

export function registerToolApprovalReplay(
  ipcMain: Pick<IpcMain, 'on' | 'removeAllListeners'>,
  api: { listPendingToolApprovals(): ToolApprovalRequest[] }
): void {
  ipcMain.removeAllListeners(TEAM_TOOL_APPROVAL_REPLAY);
  ipcMain.on(TEAM_TOOL_APPROVAL_REPLAY, (event) => {
    for (const approval of api.listPendingToolApprovals()) {
      // The asker is alive and may not be a BrowserWindow, so reply to it directly.
      // eslint-disable-next-line no-restricted-syntax -- replying to the requesting sender
      event.sender.send(TEAM_TOOL_APPROVAL_EVENT, approval);
    }
  });
}
