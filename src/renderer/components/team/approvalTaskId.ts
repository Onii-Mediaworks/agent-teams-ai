import type { ToolApprovalRequest } from '@shared/types';

/** A task tool's explicit target is the only task association this request proves. */
export function approvalTaskId(request: ToolApprovalRequest): string | undefined {
  if (!['TaskGet', 'TaskUpdate'].includes(request.toolName)) return undefined;
  const id = request.toolInput.taskId;
  return typeof id === 'string' && id.trim() ? id : undefined;
}
