import {
  APPROVAL_HISTORY_CHANNEL,
  type ApprovalHistoryApi,
} from '@features/approval-history/contracts';
import { ipcRenderer } from 'electron';

export function createApprovalHistoryBridge(): ApprovalHistoryApi {
  return {
    getApprovalHistory: () => ipcRenderer.invoke(APPROVAL_HISTORY_CHANNEL),
  };
}
