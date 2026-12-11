import { useStore } from '@renderer/store';

import { getMemberBlock, type MemberBlock } from './memberBlock';

import type { ResolvedTeamMember } from '@shared/types';

/** The block this member is under, or null while it can go on by itself. */
export function useMemberBlock(
  teamName: string | undefined,
  member: ResolvedTeamMember
): MemberBlock | null {
  return useStore((state) => getMemberBlock(state.pendingApprovals ?? [], teamName, member));
}
