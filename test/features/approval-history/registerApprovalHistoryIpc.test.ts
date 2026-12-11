// @vitest-environment node
import { APPROVAL_HISTORY_CHANNEL } from '@features/approval-history/contracts';
import {
  APPROVAL_HISTORY_LIMIT,
  registerApprovalHistoryIpc,
} from '@features/approval-history/main';
import { describe, expect, it, vi } from 'vitest';

describe('approval history', () => {
  it('answers with the newest requests first, up to the limit', () => {
    const handle = vi.fn();
    const records = Array.from({ length: APPROVAL_HISTORY_LIMIT + 5 }, (_, index) => ({
      teamName: 'alpha',
      runId: 'run',
      requestId: String(index),
      state: 'approved' as const,
      requestedAt: new Date(index * 1000).toISOString(),
    }));
    registerApprovalHistoryIpc({ handle, removeHandler: vi.fn() }, { list: () => records });

    const [channel, listener] = handle.mock.calls[0];
    const result = listener();
    expect(channel).toBe(APPROVAL_HISTORY_CHANNEL);
    expect(result).toHaveLength(APPROVAL_HISTORY_LIMIT);
    expect(result[0].requestId).toBe(String(APPROVAL_HISTORY_LIMIT + 4));
  });
});
