import { describe, expect, it } from 'vitest';

import {
  FAILURE_CLASS_ADVICE,
  failureClassFromReasonCode,
  failureClassFromText,
} from '../FailureClass';

describe('failure classes', () => {
  it.each([
    ['quota_exhausted', 'quota'],
    ['rate_limited', 'quota'],
    ['auth_error', 'auth'],
    ['network_error', 'network'],
    ['request_timeout', 'network'],
    ['filesystem_error', 'config'],
    ['protocol_proof_missing', 'defect'],
    ['unknown', 'unknown'],
  ] as const)('maps the reason code %s to %s', (code, expected) => {
    expect(failureClassFromReasonCode(code)).toBe(expected);
  });

  it('reports nothing for a cancellation the person made', () => {
    expect(failureClassFromReasonCode('user_cancelled')).toBeNull();
  });

  it.each([
    ['Authentication required', 'auth'],
    ['API Error: 401 invalid api key', 'auth'],
    ['429 Too Many Requests', 'quota'],
    ['You have hit your usage limit', 'quota'],
    ['connect ECONNREFUSED 127.0.0.1:4096', 'network'],
    ['Selected model check failed - timed out', 'network'],
    ['OpenCode readiness bridge failed: contract_violation', 'defect'],
    ['spawn opencode ENOENT', 'config'],
    ['Claude CLI binary failed to start', 'config'],
    ['something nobody planned for', 'unknown'],
  ])('classifies %j as %s', (text, expected) => {
    expect(failureClassFromText(text)).toBe(expected);
  });

  it('asks for sign-in before it suggests retrying a 401 that also says timed out', () => {
    expect(failureClassFromText('401 Unauthorized after request timed out')).toBe('auth');
  });

  it('only calls a retry useful when nothing needs to change', () => {
    const retryable = Object.entries(FAILURE_CLASS_ADVICE)
      .filter(([, advice]) => advice.retryHelps)
      .map(([name]) => name);
    expect(retryable).toEqual(['network']);
  });
});
