// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_WEB_UI_SETTINGS } from '../../../src/features/web-remote/core/domain/authSettings';
import {
  escapeDn,
  escapeFilter,
  userFromLdap,
} from '../../../src/features/web-remote/main/infrastructure/ldapAuth';
import { OidcClient } from '../../../src/features/web-remote/main/infrastructure/oidcClient';
import { hashPassword } from '../../../src/features/web-remote/main/infrastructure/passwords';
import { SignIn } from '../../../src/features/web-remote/main/infrastructure/signIn';

const password = 'synthetic-test-password';
const cookie = (sessionId: string) => ({ cookie: `agent_teams_session=${sessionId}` });

describe('local accounts', () => {
  it('signs in with the right password and gives the assigned role', async () => {
    const signIn = new SignIn({
      settings: {
        ...DEFAULT_WEB_UI_SETTINGS,
        localUsers: { ann: await hashPassword(password) },
        assignments: { users: { ann: 'viewer' }, groups: {}, fallback: null },
      },
    });
    expect((await signIn.withPassword('ann', 'wrong-password')).status).toBe('denied');
    const result = await signIn.withPassword('ann', password);
    expect(result.status).toBe('ok');
    const principal = signIn.principalFor(
      cookie(result.status === 'ok' ? result.sessionId : '')
    );
    expect([...(principal?.permissions ?? [])]).toEqual(['view']);
  });

  it('counts parallel guesses against the limit', async () => {
    const signIn = new SignIn({
      settings: { ...DEFAULT_WEB_UI_SETTINGS, localUsers: { ann: await hashPassword(password) } },
    });
    const results = await Promise.all(
      Array.from({ length: 15 }, () => signIn.withPassword('ann', 'wrong-password'))
    );
    expect(results.filter((result) => result.status === 'throttled')).toHaveLength(5);
  });
});

describe('proxy sign-in', () => {
  const secret = 'synthetic-proxy-secret';
  const signIn = new SignIn({
    settings: {
      ...DEFAULT_WEB_UI_SETTINGS,
      proxy: {
        userHeader: 'x-user',
        groupsHeader: 'x-groups',
        secretHeader: 'x-secret',
        secret,
      },
      assignments: { users: {}, groups: { admins: 'owner' }, fallback: null },
    },
  });

  it('believes the proxy only when it proves itself', () => {
    const headers = { 'x-user': 'ann', 'x-groups': 'staff|admins' };
    expect(signIn.principalFor(headers)).toBeNull();
    expect(signIn.principalFor({ ...headers, 'x-secret': 'guess' })).toBeNull();
    expect(signIn.principalFor({ ...headers, 'x-secret': secret })?.name).toBe('ann');
  });

  it('refuses someone with no role', () => {
    expect(signIn.principalFor({ 'x-user': 'eve', 'x-secret': secret })).toBeNull();
  });
});

describe('LDAP sign-in', () => {
  const settings = {
    url: 'ldaps://directory.example',
    userDnTemplate: 'uid={user},ou=people',
    groupSearchBase: 'ou=groups',
    groupFilter: '(member={dn})',
  };

  it('never binds with an empty password', async () => {
    const open = vi.fn();
    expect(await userFromLdap(settings, 'ann', '', open)).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('binds as the user and reads their groups', async () => {
    const connection = {
      bind: vi.fn(async () => undefined),
      search: vi.fn(async () => ({ searchEntries: [{ cn: 'admins' }] })),
      unbind: vi.fn(async () => undefined),
    };
    expect(await userFromLdap(settings, 'ann', password, () => connection)).toEqual({
      name: 'ann',
      groups: ['admins'],
    });
    expect(connection.bind).toHaveBeenCalledWith('uid=ann,ou=people', password);
    expect(connection.unbind).toHaveBeenCalled();
  });

  it('keeps a user name from changing the query', () => {
    expect(escapeDn('ann,ou=admins')).toBe('ann\\,ou\\=admins');
    expect(escapeFilter('*)(uid=*')).toBe('\\2a\\29\\28uid=\\2a');
  });
});

describe('OAuth sign-in', () => {
  const issuer = 'https://id.example';
  const settings = {
    issuer,
    clientId: 'agent-teams',
    clientSecret: '',
    redirectUri: 'https://teams.example/login/oidc/callback',
    usernameClaim: 'preferred_username',
    groupsClaim: 'groups',
  };

  function provider(claims: (nonce: string) => Record<string, unknown>) {
    let nonce = '';
    const request = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith('openid-configuration')) {
        return Response.json({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
        });
      }
      const payload = Buffer.from(JSON.stringify(claims(nonce))).toString('base64url');
      return Response.json({ id_token: `header.${payload}.signature` });
    });
    const client = new OidcClient(settings, request as typeof fetch);
    const begin = async () => {
      const started = await client.begin();
      nonce = new URL(started.url).searchParams.get('nonce') ?? '';
      return started;
    };
    return { client, begin };
  }

  const good = (nonce: string) => ({
    iss: issuer,
    aud: 'agent-teams',
    exp: Date.now() / 1000 + 60,
    nonce,
    preferred_username: 'ann',
    groups: ['admins'],
  });

  it('accepts a matching ID token, once', async () => {
    const { client, begin } = provider(good);
    const { state } = await begin();
    expect(await client.finish('code', state)).toEqual({ name: 'ann', groups: ['admins'] });
    await expect(client.finish('code', state)).rejects.toThrow('expired');
  });

  it.each([
    ['issuer', { iss: 'https://other.example' }],
    ['application', { aud: 'other' }],
    ['expired', { exp: 1 }],
    ['another sign-in', { nonce: 'other' }],
  ])('rejects a token with the wrong %s', async (reason, change) => {
    const { client, begin } = provider((nonce) => ({ ...good(nonce), ...change }));
    const { state } = await begin();
    await expect(client.finish('code', state)).rejects.toThrow(reason);
  });
});
