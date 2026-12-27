import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { isToolApprovalFileReadRequest,readPendingApprovalFile } from './readPendingApprovalFile';

import type { ToolApprovalRequest } from '@shared/types';

const request = {
  teamName: 'team',
  runId: 'run',
  requestId: 'approval',
  filePath: path.resolve('test-preview.txt'),
};
const approval: ToolApprovalRequest = {
  ...request,
  source: 'lead',
  toolName: 'Write',
  toolInput: { file_path: request.filePath },
  receivedAt: '2026-12-27T00:00:00.000Z',
};
const content = { content: 'synthetic only', exists: true, truncated: false, isBinary: false };

describe('pending approval preview authority', () => {
  it('rejects malformed and unscoped requests', () => {
    expect(isToolApprovalFileReadRequest(request.filePath)).toBe(false);
    expect(isToolApprovalFileReadRequest({ ...request, runId: '' })).toBe(false);
    expect(isToolApprovalFileReadRequest(request)).toBe(true);
  });

  it('never calls the file reader for an ambiguous, wrong-tool or wrong-path approval', async () => {
    const read = vi.fn(async () => content);
    for (const pending of [
      [],
      [approval, approval],
      [{ ...approval, toolName: 'Read' }],
      [{ ...approval, toolInput: { file_path: 'different' } }],
    ]) {
      await expect(readPendingApprovalFile(request, () => pending, { read })).resolves.toBeNull();
    }
    expect(read).not.toHaveBeenCalled();
  });

  it.each(['dismissed', 'recreated', 'path changed'] as const)(
    'drops a completed filesystem read when the pending generation is %s',
    async (change) => {
      const record = { ...approval, toolInput: { ...approval.toolInput } };
      let pending = [record];
      const read = vi.fn(async () => {
        if (change === 'dismissed') pending = [];
        else if (change === 'recreated') pending = [{ ...record }];
        else record.toolInput.file_path = 'other-path';
        return content;
      });
      await expect(readPendingApprovalFile(request, () => pending, { read })).resolves.toBeNull();
      expect(read).toHaveBeenCalledTimes(1);
    }
  );
});
