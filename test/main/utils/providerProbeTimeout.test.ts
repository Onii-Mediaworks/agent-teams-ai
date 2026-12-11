// @vitest-environment node
import {
  DEFAULT_PROVIDER_PROBE_TIMEOUT_MS,
  providerProbeTimeoutMs,
} from '@main/utils/providerProbeTimeout';
import { describe, expect, it } from 'vitest';

describe('provider startup check timeout', () => {
  it('allows a slow first run by default', () => {
    expect(providerProbeTimeoutMs({})).toBe(DEFAULT_PROVIDER_PROBE_TIMEOUT_MS);
  });

  it('takes the operator setting', () => {
    expect(providerProbeTimeoutMs({ AGENT_TEAMS_PROVIDER_TIMEOUT_MS: '60000' })).toBe(60_000);
  });

  it.each(['', 'soon', '5', '-1', '99999999', '1500.5'])('ignores %j', (value) => {
    expect(providerProbeTimeoutMs({ AGENT_TEAMS_PROVIDER_TIMEOUT_MS: value })).toBe(
      DEFAULT_PROVIDER_PROBE_TIMEOUT_MS
    );
  });
});
