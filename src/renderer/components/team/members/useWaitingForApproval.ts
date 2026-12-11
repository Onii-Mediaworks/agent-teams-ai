import { useStore } from '@renderer/store';
import { isLeadMember } from '@shared/utils/leadDetection';

import type { ResolvedTeamMember, ToolApprovalRequest } from '@shared/types';

export function isWaitingForApproval(
  approvals: readonly ToolApprovalRequest[],
  teamName: string | undefined,
  member: ResolvedTeamMember
): boolean {
  return approvals.some(
    (approval) =>
      approval.teamName === teamName &&
      (approval.source === member.name || (approval.source === 'lead' && isLeadMember(member)))
  );
}

/** True while a tool request from this member is waiting for an answer. */
export function useWaitingForApproval(
  teamName: string | undefined,
  member: ResolvedTeamMember
): boolean {
  return useStore((state) => isWaitingForApproval(state.pendingApprovals ?? [], teamName, member));
}
