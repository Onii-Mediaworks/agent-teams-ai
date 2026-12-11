// @vitest-environment node
import { refusal, resolveServerAccess } from '@features/server-access/main';
import { describe, expect, it } from 'vitest';

const password = 'synthetic-test-password';
const basic = (value: string): string => `Basic ${Buffer.from(`any:${value}`).toString('base64')}`;

describe('standalone server access', () => {
  it('listens on this machine only by default', () => {
    expect(resolveServerAccess({}).host).toBe('127.0.0.1');
  });

  it('will not listen on the network without a password', () => {
    expect(() => resolveServerAccess({ HOST: '0.0.0.0' })).toThrow('without a password');
    expect(() =>
      resolveServerAccess({ HOST: '0.0.0.0', AGENT_TEAMS_SERVER_PASSWORD: 'short' })
    ).toThrow('at least');
    expect(
      resolveServerAccess({ HOST: '0.0.0.0', AGENT_TEAMS_SERVER_PASSWORD: password }).host
    ).toBe('0.0.0.0');
    expect(
      resolveServerAccess({ HOST: '0.0.0.0', AGENT_TEAMS_ALLOW_UNAUTHENTICATED_NETWORK: '1' }).host
    ).toBe('0.0.0.0');
  });

  it('asks for the password', () => {
    const access = resolveServerAccess({ HOST: '0.0.0.0', AGENT_TEAMS_SERVER_PASSWORD: password });
    const host = 'server:3456';
    expect(refusal(access, { host })?.status).toBe(401);
    expect(refusal(access, { host, authorization: basic('wrong') })?.status).toBe(401);
    expect(refusal(access, { host, authorization: basic(password) })).toBeNull();
  });

  it('refuses other websites, even with the browser holding the password', () => {
    const access = resolveServerAccess({ HOST: '0.0.0.0', AGENT_TEAMS_SERVER_PASSWORD: password });
    const headers = { host: 'server:3456', authorization: basic(password) };
    expect(refusal(access, { ...headers, origin: 'https://evil.example' })?.status).toBe(403);
    expect(refusal(access, { ...headers, origin: 'http://server:3456' })).toBeNull();
  });

  it('refuses a foreign name that resolves to this machine', () => {
    const access = resolveServerAccess({});
    expect(refusal(access, { host: 'evil.example:3456' })?.status).toBe(403);
    expect(refusal(access, { host: 'localhost:3456' })).toBeNull();
    expect(refusal(access, { host: '[::1]:3456' })).toBeNull();
  });
});
