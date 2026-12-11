import type { ToolApprovalRequest } from '@shared/types/team';

/** Appends a request, replacing an earlier copy delivered by a replay. */
export function addPendingApproval(
  pending: readonly ToolApprovalRequest[],
  request: ToolApprovalRequest
): ToolApprovalRequest[] {
  return [...pending.filter((item) => item.requestId !== request.requestId), request];
}
