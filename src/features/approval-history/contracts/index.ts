// "team:" channels are also available to a signed-in web UI.
export const APPROVAL_HISTORY_CHANNEL = 'team:approvalHistory';

export interface ApprovalHistoryEntry {
  teamName: string;
  runId: string;
  requestId: string;
  state: 'pending' | 'approved' | 'denied' | 'cancelled' | 'expired' | 'orphaned' | 'unknown';
  /** Absent means a tool call. */
  kind?: 'tool' | 'message';
  /** For a message: what would be sent and where. */
  summary?: string;
  /** Which agent asked. */
  source?: string;
  toolName?: string;
  toolInput?: string;
  requestedAt?: string;
  decidedAt?: string;
  decidedBy?: 'user' | 'policy' | 'timeout' | 'runtime' | 'app';
  message?: string;
}

export interface ApprovalHistoryApi {
  /** The most recent approval requests, newest first. */
  getApprovalHistory: () => Promise<ApprovalHistoryEntry[]>;
}
