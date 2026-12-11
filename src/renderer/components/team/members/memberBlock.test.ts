import { describe, expect, it } from 'vitest';

import { getMemberBlock } from './memberBlock';

import type { MemberRuntimeAdvisory, ResolvedTeamMember, ToolApprovalRequest } from '@shared/types';

const member = (advisory?: Partial<MemberRuntimeAdvisory>): ResolvedTeamMember =>
  ({
    name: 'alice',
    ...(advisory
      ? { runtimeAdvisory: { kind: 'api_error', observedAt: '2026-01-01T00:00:00Z', ...advisory } }
      : {}),
  }) as unknown as ResolvedTeamMember;

const approval = (source: string): ToolApprovalRequest =>
  ({ teamName: 'synthetic', source, requestId: 'r1', runId: 'run' }) as ToolApprovalRequest;

describe('getMemberBlock', () => {
  it('blocks a member that has an approval waiting, whatever its runtime', () => {
    expect(getMemberBlock([approval('alice')], 'synthetic', member())?.reason).toBe('approval');
  });

  it('does not block on someone else’s approval or another team’s', () => {
    expect(getMemberBlock([approval('bob')], 'synthetic', member())).toBeNull();
    expect(getMemberBlock([approval('alice')], 'other', member())).toBeNull();
  });

  it.each([
    ['auth_error', 'sign-in'],
    ['quota_exhausted', 'usage-limit'],
    ['rate_limited', 'usage-limit'],
    ['filesystem_error', 'setup'],
  ] as const)('blocks on a %s error with the reason %s', (reasonCode, reason) => {
    expect(getMemberBlock([], 'synthetic', member({ reasonCode }))?.reason).toBe(reason);
  });

  it('does not block on a connection problem, a retry in progress, or an unknown error', () => {
    expect(getMemberBlock([], 'synthetic', member({ reasonCode: 'network_error' }))).toBeNull();
    expect(
      getMemberBlock([], 'synthetic', member({ kind: 'sdk_retrying', reasonCode: 'auth_error' }))
    ).toBeNull();
    expect(getMemberBlock([], 'synthetic', member({ reasonCode: 'unknown' }))).toBeNull();
    expect(getMemberBlock([], 'synthetic', member({}))).toBeNull();
  });

  it('prefers the approval when both apply', () => {
    expect(
      getMemberBlock([approval('alice')], 'synthetic', member({ reasonCode: 'auth_error' }))?.reason
    ).toBe('approval');
  });
});
