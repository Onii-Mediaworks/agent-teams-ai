import { failureClassFromReasonCode } from '@features/team-runtime-recovery/renderer';

import { isWaitingForApproval } from './useWaitingForApproval';

import type { MemberRuntimeAdvisory, ResolvedTeamMember, ToolApprovalRequest } from '@shared/types';

/** Why a member cannot go on until a person does something. */
export type MemberBlockReason = 'approval' | 'sign-in' | 'usage-limit' | 'setup';

export interface MemberBlock {
  reason: MemberBlockReason;
  label: string;
  dotClass: string;
}

const BLOCKS: Readonly<Record<MemberBlockReason, MemberBlock>> = {
  approval: {
    reason: 'approval',
    label: 'blocked: needs your approval',
    // Pulses because the answer is wanted now.
    dotClass: 'bg-amber-400 animate-pulse',
  },
  'sign-in': { reason: 'sign-in', label: 'blocked: sign-in needed', dotClass: 'bg-amber-400' },
  'usage-limit': {
    reason: 'usage-limit',
    label: 'blocked: usage limit reached',
    dotClass: 'bg-amber-400',
  },
  setup: { reason: 'setup', label: 'blocked: needs setup', dotClass: 'bg-amber-400' },
};

/**
 * A member is blocked, not active, when it stopped on something only a person can fix:
 * an approval nobody has answered, or a failure that retrying will not clear. A retry
 * that is still under way, or a connection problem, is not a block.
 */
export function getMemberBlock(
  approvals: readonly ToolApprovalRequest[],
  teamName: string | undefined,
  member: ResolvedTeamMember
): MemberBlock | null {
  if (isWaitingForApproval(approvals, teamName, member)) return BLOCKS.approval;
  const advisory: MemberRuntimeAdvisory | undefined = member.runtimeAdvisory;
  if (advisory?.kind !== 'api_error' || !advisory.reasonCode) return null;
  switch (failureClassFromReasonCode(advisory.reasonCode)) {
    case 'auth':
      return BLOCKS['sign-in'];
    case 'quota':
      return BLOCKS['usage-limit'];
    case 'config':
      return BLOCKS.setup;
    default:
      return null;
  }
}
