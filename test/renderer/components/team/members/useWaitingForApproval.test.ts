import { isWaitingForApproval } from '@renderer/components/team/members/useWaitingForApproval';
import { describe, expect, it } from 'vitest';

import type { ResolvedTeamMember, ToolApprovalRequest } from '@shared/types';

const member = (name: string, agentType?: string): ResolvedTeamMember =>
  ({ name, agentType }) as ResolvedTeamMember;
const from = (source: string): ToolApprovalRequest =>
  ({ teamName: 'alpha', source }) as ToolApprovalRequest;

describe('members waiting for an approval', () => {
  it('marks only the member who asked, in that team', () => {
    expect(isWaitingForApproval([from('bob')], 'alpha', member('bob'))).toBe(true);
    expect(isWaitingForApproval([from('bob')], 'alpha', member('carol'))).toBe(false);
    expect(isWaitingForApproval([from('bob')], 'beta', member('bob'))).toBe(false);
  });

  it('marks the lead for requests from the lead', () => {
    expect(isWaitingForApproval([from('lead')], 'alpha', member('team-lead', 'team-lead'))).toBe(
      true
    );
    expect(isWaitingForApproval([from('lead')], 'alpha', member('bob'))).toBe(false);
  });
});
