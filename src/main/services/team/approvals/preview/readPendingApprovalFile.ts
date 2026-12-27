import path from 'node:path';

import type { ToolApprovalFileReaderPort } from './ToolApprovalFileReaderPort';
import type {
  ToolApprovalFileContent,
  ToolApprovalFileReadRequest,
  ToolApprovalRequest,
} from '@shared/types';

export function isToolApprovalFileReadRequest(
  input: unknown
): input is ToolApprovalFileReadRequest {
  if (input === null || typeof input !== 'object') return false;
  const request = input as Record<string, unknown>;
  return ['teamName', 'runId', 'requestId', 'filePath'].every(
    (key) => typeof request[key] === 'string' && request[key].trim().length > 0
  );
}

function approvedTarget(
  approvals: readonly ToolApprovalRequest[],
  request: ToolApprovalFileReadRequest
): ToolApprovalRequest | null {
  const exact = approvals.filter(
    (approval) =>
      approval.teamName === request.teamName &&
      approval.runId === request.runId &&
      approval.requestId === request.requestId
  );
  if (exact.length !== 1) return null;
  const approval = exact[0];
  if (approval.toolName !== 'Write' && approval.toolName !== 'Edit') return null;
  return approval.toolInput.file_path === request.filePath ? approval : null;
}

/** Only the server-owned pending approval can authorize this read. */
export async function readPendingApprovalFile(
  request: ToolApprovalFileReadRequest,
  listPending: () => readonly ToolApprovalRequest[],
  reader: ToolApprovalFileReaderPort
): Promise<ToolApprovalFileContent | null> {
  if (!path.isAbsolute(request.filePath)) return null;
  const target = approvedTarget(listPending(), request);
  if (!target) return null;
  const content = await reader.read(request.filePath);
  // Object identity is stable within both current pending approval maps and
  // distinguishes a dismissed/recreated approval even when all fields match.
  if (approvedTarget(listPending(), request) !== target) return null;
  return content;
}
